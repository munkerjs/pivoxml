// XML görsel aynalama: tedarikçi/kaynak görsel URL'lerini KENDİ sistemimize indirir ve
// public/uploads/export-images/<exportId>/ altında saklar; XML'de bizim URL'imizi veririz.
// Ürün XML'den çıkınca (kural/kaldırma) artık referans edilmeyen dosyalar GC ile silinir.
import { mkdir, writeFile, readdir, rm, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { safeFetch } from "../safeFetch";

const ROOT = path.join(process.cwd(), "public", "uploads", "export-images");
const MAX_BYTES = 8 * 1024 * 1024; // görsel başına 8MB üst sınır
const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/gif": "gif", "image/svg+xml": "svg", "image/avif": "avif",
};

function dirOf(exportId: string): string {
  return path.join(ROOT, exportId.replace(/[^a-z0-9-]/gi, ""));
}
function hashName(url: string): string {
  return createHash("sha1").update(url).digest("hex").slice(0, 20);
}
/** URL uzantısından ext tahmini (yoksa boş). */
function extFromUrl(url: string): string {
  const m = url.split("?")[0].match(/\.(jpe?g|png|webp|gif|svg|avif)$/i);
  return m ? m[1].toLowerCase().replace("jpeg", "jpg") : "";
}

export interface MirrorResult {
  /** kaynak URL → bizim public yol. İndirilemeyen görsel map'e GİRMEZ → XML'de o görsel atlanır (tedarikçi URL'i sızmaz). */
  map: Map<string, string>;
  /** bu üretimde kullanılan dosya adları (GC referansı). */
  usedFiles: Set<string>;
}

/** Görselleri indirip aynalar. base boşsa yol göreli döner (aynı-origin tüketiciler için). */
export async function mirrorExportImages(exportId: string, urls: string[], base: string): Promise<MirrorResult> {
  const uniq = [...new Set(urls.filter((u) => /^https?:\/\//i.test(u)))];
  const dir = dirOf(exportId);
  const map = new Map<string, string>();
  const usedFiles = new Set<string>();
  if (!uniq.length) return { map, usedFiles };
  await mkdir(dir, { recursive: true });

  // Var olan dosyalar (yeniden indirmemek için)
  const existing = new Set(await readdir(dir).catch(() => [] as string[]));

  const mirrorOne = async (url: string): Promise<void> => {
    const h = hashName(url);
    // Zaten inmiş bir dosya var mı (herhangi bir uzantıyla)?
    const found = [...existing].find((f) => f.startsWith(h + "."));
    if (found) {
      usedFiles.add(found);
      map.set(url, publicPath(exportId, found, base));
      return;
    }
    try {
      const res = await safeFetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; VelocityBot/1.0)" }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) return; // başarısız → map'e girmez → XML'de atlanır
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      const ext = EXT_BY_TYPE[type] || extFromUrl(url) || "jpg";
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_BYTES) return;
      const fname = `${h}.${ext}`;
      await writeFile(path.join(dir, fname), buf);
      existing.add(fname);
      usedFiles.add(fname);
      map.set(url, publicPath(exportId, fname, base));
    } catch { /* indirilemedi → map'e girmez → XML'de atlanır */ }
  };

  // Sınırlı eşzamanlılık: 20.000 ürünlük export'ta on binlerce eşzamanlı fetch (EMFILE/OOM/CDN-ban)
  // yerine sabit boyutlu havuz. Her biri arrayBuffer ile 8MB'a kadar RAM tuttuğu için tavan şart.
  const CONCURRENCY = 8;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, uniq.length) }, async () => {
    while (cursor < uniq.length) {
      const u = uniq[cursor++];
      await mirrorOne(u);
    }
  });
  await Promise.all(workers);

  return { map, usedFiles };
}

function publicPath(exportId: string, fname: string, base: string): string {
  const rel = `/uploads/export-images/${exportId.replace(/[^a-z0-9-]/gi, "")}/${fname}`;
  return base ? `${base.replace(/\/$/, "")}${rel}` : rel;
}

/** Bu üretimde kullanılmayan (ürün kaldırılmış) görselleri diskten siler. */
export async function gcExportImages(exportId: string, usedFiles: Set<string>): Promise<number> {
  const dir = dirOf(exportId);
  let removed = 0;
  try {
    for (const f of await readdir(dir)) {
      if (usedFiles.has(f)) continue;
      try { const s = await stat(path.join(dir, f)); if (s.isFile()) { await rm(path.join(dir, f)); removed++; } } catch { /* atla */ }
    }
  } catch { /* dizin yoksa */ }
  return removed;
}

/** Export silinince tüm aynalanan görselleri kaldırır. */
export async function removeExportImages(exportId: string): Promise<void> {
  await rm(dirOf(exportId), { recursive: true, force: true }).catch(() => {});
}
