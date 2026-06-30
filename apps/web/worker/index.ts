import { Worker } from "bullmq";
import { connection, FEED_QUEUE, type FeedRunJob } from "../src/lib/feeds/queue";
import { runFeedPipeline } from "../src/lib/feeds/runEngine";

const GLOBAL_CONCURRENCY = Number(process.env.FEED_WORKER_CONCURRENCY ?? 4);
const PER_TENANT_LIMIT = Number(process.env.FEED_WORKER_PER_TENANT ?? 1);
const LOCK_TTL_MS = 1000 * 60 * 30; // 30 dk feed kilidi

const inFlightByTenant = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acquireTenantSlot(tenantId: string): Promise<void> {
  for (;;) {
    const n = inFlightByTenant.get(tenantId) ?? 0;
    if (n < PER_TENANT_LIMIT) { inFlightByTenant.set(tenantId, n + 1); return; }
    await sleep(250);
  }
}
function releaseTenantSlot(tenantId: string): void {
  const n = (inFlightByTenant.get(tenantId) ?? 1) - 1;
  if (n <= 0) inFlightByTenant.delete(tenantId); else inFlightByTenant.set(tenantId, n);
}

async function withFeedLock<T>(feedId: string, fn: () => Promise<T>): Promise<T | null> {
  const key = `lock:feed:${feedId}`;
  const ok = await connection.set(key, "1", "PX", LOCK_TTL_MS, "NX");
  if (ok !== "OK") return null; // başka worker bu feed'i işliyor
  try { return await fn(); } finally { await connection.del(key); }
}

const worker = new Worker<FeedRunJob>(
  FEED_QUEUE,
  async (job) => {
    const { tenantId, feedId, trigger } = job.data;
    await acquireTenantSlot(tenantId);
    try {
      const ran = await withFeedLock(feedId, async () => {
        for await (const ev of runFeedPipeline(tenantId, feedId, trigger)) {
          if (ev.type === "error") throw new Error(ev.message);
        }
        return true;
      });
      if (ran === null) { await sleep(2000); throw new Error("feed kilitli (eşzamanlı çalıştırma) — yeniden denenecek"); }
    } finally {
      releaseTenantSlot(tenantId);
    }
  },
  { connection, concurrency: GLOBAL_CONCURRENCY },
);

worker.on("failed", (job, err) => console.error(`[feed-worker] ${job?.data?.feedId} başarısız:`, err.message));
worker.on("completed", (job) => console.log(`[feed-worker] ${job.data.feedId} tamam`));
console.log(`[feed-worker] dinliyor (concurrency=${GLOBAL_CONCURRENCY}, perTenant=${PER_TENANT_LIMIT})`);
