import IORedis from "ioredis";
import type { ForceSyncProgress } from "../manualSync/progress";
import { randomUUID } from "node:crypto";
import { schedulerState, visibleRun, type MonitorRunDetails, type MonitorRunItem, type MonitorLive, type MonitorProduct, type MonitorRun } from "./state";
export type { MonitorLive, MonitorRun, MonitorProduct } from "./state";

// BullMQ'nun sonsuz yeniden denemeli bağlantısını kullanma: gözlem hatası satışı bekletmemeli.
const redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6380", {
  lazyConnect: true, maxRetriesPerRequest: 0, commandTimeout: 800, connectTimeout: 800,
  retryStrategy: () => 10_000,
});
redis.on("error", () => {});
let unavailableUntil = 0;
async function safely<T>(work: () => Promise<T>): Promise<T | null> {
  if (Date.now() < unavailableUntil) return null;
  try { return await work(); } catch { unavailableUntil = Date.now() + 60_000; return null; }
}
const indexKey = (tid: string, channel: string) => `sync-monitor:${tid}:${channel}:runs`;
const runKey = (tid: string, channel: string, id: string) => `sync-monitor:${tid}:${channel}:${id}`;
const itemKey = (tid: string, channel: string, id: string) => `${runKey(tid, channel, id)}:items`;
const orderKey = (tid: string, channel: string, id: string) => `${runKey(tid, channel, id)}:order`;
const schedulerKey = "sync-monitor:scheduler";
const TTL_SECONDS = 24 * 60 * 60;
export async function writeMonitorScheduler(nextCheckAt: number | null): Promise<void> {
  await safely(() => redis.set(schedulerKey, JSON.stringify({ at: Date.now(), nextCheckAt }), "EX", 180));
}
export async function readMonitorLive(tid: string, channelId: string): Promise<MonitorLive | null> {
  return safely(async () => {
    const now = Date.now();
    const [scheduler, ids] = await Promise.all([redis.get(schedulerKey), redis.zrevrangebyscore(indexKey(tid, channelId), "+inf", now - TTL_SECONDS * 1000, "LIMIT", 0, 30)]);
    const raw = ids.length ? await redis.mget(ids.map(id => runKey(tid, channelId, id))) : [];
    const runs = raw.filter((v): v is string => !!v).map(v => visibleRun(JSON.parse(v) as MonitorRun, now));
    return { observedAt: now, ...schedulerState(scheduler ? JSON.parse(scheduler) : null, now), runs };
  });
}
/** Her çağrı ayrı kimlik taşır: feed, drain ve manuel işler birbirinin durumunu ezmez. */
export class SyncObservation {
  private readonly id = randomUUID();
  private readonly runs = new Map<string, MonitorRun>();
  private readonly items = new Map<string, Map<string, MonitorRunItem>>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private flushing: Promise<void> | null = null;
  constructor(private readonly tid: string, source: string, targets: {channelId: string; total: number}[]) {
    const now = Date.now();
    for (const t of targets) this.runs.set(t.channelId, { detailsVersion: 1, id: this.id, source, startedAt: now, updatedAt: now, finishedAt: null, state: "running", total: t.total, processed: 0, sent: 0, failed: 0, current: [], phase: "preparing" });
  }
  async start() {
    if (!this.runs.size) return this;
    await this.flush();
    this.timer = setInterval(() => { void this.flush(); }, 20_000);
    this.timer.unref();
    return this;
  }
  private async flush(): Promise<void> {
    // Eski heartbeat son durumun üstüne yazmasın.
    if (this.flushing) await this.flushing;
    this.flushing = this.persist();
    await this.flushing;
    this.flushing = null;
  }
  private async persist() {
    if (!this.runs.size) return;
    await safely(async () => {
      const now = Date.now();
      const pipe = redis.pipeline();
      for (const [ch, run] of this.runs) {
        if (run.state === "running") run.updatedAt = now;
        pipe.set(runKey(this.tid, ch, this.id), JSON.stringify(run), "EX", TTL_SECONDS);
        pipe.zadd(indexKey(this.tid, ch), now, this.id);
        pipe.zremrangebyscore(indexKey(this.tid, ch), "-inf", now - TTL_SECONDS * 1000);
        pipe.expire(indexKey(this.tid, ch), TTL_SECONDS);
        const details = this.items.get(ch);
        if (details?.size) {
          for (const item of details.values()) {
            pipe.hset(itemKey(this.tid, ch, this.id), item.id, JSON.stringify(item));
            pipe.zadd(orderKey(this.tid, ch, this.id), item.at, item.id);
          }
          // snapshot kuyruğa girdi; yeni kayıtlar sonraki flush tarafından yazılır.
          details.clear();
        }
        pipe.expire(itemKey(this.tid, ch, this.id), TTL_SECONDS);
        pipe.expire(orderKey(this.tid, ch, this.id), TTL_SECONDS);
      }
      const result = await pipe.exec();
      if (result?.some(([error]) => error)) throw new Error("Monitor write failed");
    });
  }
  async sending(channel: string, products: MonitorProduct[]) {
    if (this.closed) return;
    const run = this.runs.get(channel); if (!run) return;
    run.current = products; run.phase = "sending";
    this.record(channel, products.map(p => ({ ...p, at: Date.now(), state: "sending" })));
    await this.flush();
  }
  record(channel: string, items: MonitorRunItem[]) {
    if (this.closed || !this.runs.has(channel)) return;
    const pending = this.items.get(channel) ?? new Map<string, MonitorRunItem>();
    for (const item of items) pending.set(item.id, item);
    this.items.set(channel, pending);
  }
  async settled(channel: string, processed: number, sent = 0, failed = 0) {
    if (this.closed) return;
    const run = this.runs.get(channel); if (!run) return;
    run.processed += processed; run.total = Math.max(run.total, run.processed);
    run.sent += sent; run.failed += failed; run.current = []; run.phase = "waiting";
    // Atlanan ürünleri tek tek Redis'e yazma; heartbeat ya da sonraki batch bunları taşır.
    if (sent || failed) await this.flush();
  }
  async finish() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const run of this.runs.values()) {
      run.state = run.processed >= run.total ? "done" : "interrupted";
      run.phase = "done"; run.current = []; run.finishedAt = Date.now(); run.updatedAt = Date.now();
    }
    await this.flush();
  }
}

/** Eski kuyruk işaretini de süre sınırlı gözlem bağlantısından oku. */
export async function readQueuedMonitor(tid: string, channelId: string): Promise<ForceSyncProgress | null> {
  return safely(async () => {
    const raw = await redis.get(`manual-sync-progress:${tid}:${channelId}`);
    if (!raw) return null;
    const value = JSON.parse(raw) as ForceSyncProgress;
    return value.state === "queued" && Date.now() - value.startedAt < 60 * 60_000 ? value : null;
  });
}


/** Ayrıntılar da tenant + site + iş kimliğiyle ayrılır; bütün katalog taranmaz. */
export async function readMonitorRunDetails(tid: string, channelId: string, id: string, pageIndex: number, pageSize: number, filters: { search?: string; state?: string } = {}): Promise<MonitorRunDetails | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Geçersiz işlem kimliği.");
  const page = Number.isFinite(pageIndex) ? Math.max(0, Math.min(1000000, Math.trunc(pageIndex))) : 0;
  const size = Number.isFinite(pageSize) ? Math.max(1, Math.min(1000, Math.trunc(pageSize))) : 100;
  return safely(async () => {
    const raw = await redis.get(runKey(tid, channelId, id));
    if (!raw) return null;
    const run = visibleRun(JSON.parse(raw) as MonitorRun, Date.now());
    const recordedTotal = await redis.zcard(orderKey(tid, channelId, id));
    const search = (filters.search ?? "").trim().slice(0, 200).toLocaleLowerCase("tr-TR");
    const state = ["sending", "sent", "skipped", "error", "removed", "unknown"].includes(filters.state ?? "") ? filters.state : "";
    const decode = (values: (string | null)[]) => values.filter((v): v is string => !!v).map(v => {
      const item = JSON.parse(v) as MonitorRunItem;
      return item.state === "sending" && run.state !== "running" ? { ...item, state: "unknown" as const, note: "Gönderim başladı; sonuç kaydı alınamadı." } : item;
    });
    let rows: MonitorRunItem[] = [], total = recordedTotal;
    if (search || state) {
      total = 0;
      // Filtre yalnız görünen sayfaya değil, tüm işlem kayıtlarına uygulanır.
      for (let offset = 0; offset < recordedTotal; offset += 500) {
        const ids = await redis.zrevrange(orderKey(tid, channelId, id), offset, offset + 499);
        const items = decode(ids.length ? await redis.hmget(itemKey(tid, channelId, id), ...ids) : []);
        for (const item of items) {
          if (state && item.state !== state) continue;
          if (search && ![item.name, item.sku, item.note].join(" ").toLocaleLowerCase("tr-TR").includes(search)) continue;
          if (total >= page * size && rows.length < size) rows.push(item);
          total++;
        }
      }
    } else {
      const ids = await redis.zrevrange(orderKey(tid, channelId, id), page * size, (page + 1) * size - 1);
      rows = decode(ids.length ? await redis.hmget(itemKey(tid, channelId, id), ...ids) : []);
    }
    return { run, rows, total, recordedTotal, available: run.detailsVersion === 1 };
  });
}
