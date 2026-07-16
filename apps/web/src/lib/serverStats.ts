// Sunucu (HOST) metrikleri — yalnız sunucuda çalışır.
// NOT: Docker'da /proc/{meminfo,cpuinfo,loadavg} namespace'lenMEZ; compose'da mem_limit de yok.
// Bu yüzden container içinden okunan bu değerler HOST'un gerçek değerleridir (ekstra mount gerekmez).
import os from "node:os";
import { statfs, readFile } from "node:fs/promises";

export interface ServerStatus {
  cpu: { usagePct: number; cores: number; load1: number; load5: number; load15: number; model: string };
  mem: { totalBytes: number; usedBytes: number; availableBytes: number; usedPct: number; source: "MemAvailable" | "os.freemem" };
  disk: { totalBytes: number; usedBytes: number; freeBytes: number; usedPct: number; path: string } | null;
  host: { platform: string; release: string; arch: string; hostname: string; uptimeSec: number };
  app: { nodeVersion: string; uptimeSec: number; rssBytes: number; heapUsedBytes: number };
  at: string;
}

const cpuTimes = () => os.cpus().reduce((a, c) => {
  const t = c.times;
  a.idle += t.idle;
  a.total += t.user + t.nice + t.sys + t.idle + t.irq;
  return a;
}, { idle: 0, total: 0 });

/** Anlık CPU kullanımı: iki örnek arasındaki idle/total farkı (loadavg'den farklı; gerçek yüzde). */
async function cpuUsagePct(sampleMs = 300): Promise<number> {
  const a = cpuTimes();
  await new Promise((r) => setTimeout(r, sampleMs));
  const b = cpuTimes();
  const idle = b.idle - a.idle;
  const total = b.total - a.total;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idle / total) * 100)));
}

/**
 * RAM: os.freemem() Linux'ta MemFree'dir ve önbelleği (cache/buffers) HARİÇ tutar → "%95 dolu" gibi
 * yanıltıcı görünür. Gerçek ölçüt MemAvailable'dır (geri alınabilir önbellek dâhil).
 */
async function memInfo(): Promise<ServerStatus["mem"]> {
  const totalBytes = os.totalmem();
  let availableBytes = os.freemem();
  let source: ServerStatus["mem"]["source"] = "os.freemem";
  try {
    const txt = await readFile("/proc/meminfo", "utf8");
    const m = /MemAvailable:\s+(\d+)\s+kB/.exec(txt);
    if (m) { availableBytes = Number(m[1]) * 1024; source = "MemAvailable"; }
  } catch { /* Linux değil → os.freemem() ile devam */ }
  const usedBytes = Math.max(0, totalBytes - availableBytes);
  return { totalBytes, usedBytes, availableBytes, usedPct: totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0, source };
}

// uploads named volume'ü host diskinde durur → oradaki statfs host diskini yansıtır.
// Sırayla dener (prod → kök → çalışma dizini) ki lokalde de bir sonuç dönsün.
const DISK_PATHS = ["/app/apps/web/public/uploads", "/", process.cwd()];

async function diskInfo(): Promise<ServerStatus["disk"]> {
  for (const path of DISK_PATHS) {
    try {
      const s = await statfs(path);
      const totalBytes = s.blocks * s.bsize;
      const freeBytes = s.bavail * s.bsize; // bavail: normal kullanıcıya AÇIK olan (dürüst ölçüt)
      if (totalBytes > 0) {
        const usedBytes = totalBytes - freeBytes;
        return { totalBytes, usedBytes, freeBytes, usedPct: Math.round((usedBytes / totalBytes) * 100), path };
      }
    } catch { /* sıradaki yolu dene */ }
  }
  return null;
}

export async function collectServerStatus(): Promise<ServerStatus> {
  const [usagePct, mem, disk] = await Promise.all([cpuUsagePct(), memInfo(), diskInfo()]);
  const cpus = os.cpus();
  const [load1, load5, load15] = os.loadavg();
  const m = process.memoryUsage();
  return {
    cpu: { usagePct, cores: cpus.length, load1, load5, load15, model: cpus[0]?.model?.trim() ?? "—" },
    mem,
    disk,
    host: { platform: os.platform(), release: os.release(), arch: os.arch(), hostname: os.hostname(), uptimeSec: os.uptime() },
    app: { nodeVersion: process.version, uptimeSec: process.uptime(), rssBytes: m.rss, heapUsedBytes: m.heapUsed },
    at: new Date().toISOString(),
  };
}
