import { Queue } from "bullmq";
import IORedis from "ioredis";

export interface FeedRunJob { tenantId: string; feedId: string; trigger: "manual" | "scheduled" }

const url = process.env.REDIS_URL ?? "redis://localhost:6380";
// BullMQ için maxRetriesPerRequest: null zorunlu. lazyConnect: build sırasında bağlanma.
export const connection = new IORedis(url, { maxRetriesPerRequest: null, lazyConnect: true });
export const FEED_QUEUE = "feed-runs";
export const feedQueue = new Queue<FeedRunJob>(FEED_QUEUE, { connection });

/** Worker canlılık anahtarı: worker her 10 sn tazeler (30 sn TTL). Admin paneli buradan "canlı mı" okur. */
export const WORKER_HEARTBEAT_KEY = "feed-worker:heartbeat";

/**
 * Aynı feed kuyrukta beklerken tekrar eklenmesin diye jobId = feed-<id> (BullMQ ':' kabul etmez).
 * DİKKAT: BullMQ aynı jobId ile add'i sessizce yok sayar. Tamamlanan/başarısız iş kuyrukta tutulduğu
 * için (removeOnComplete>0), tekrar tetiklemede eski iş temizlenmezse yeni iş HİÇ eklenmez.
 * Bu yüzden eklemeden önce: bitmiş (completed/failed/unknown) kalıntıyı sil; sırada/işleniyorsa atla.
 */
export async function enqueueFeedRun(job: FeedRunJob): Promise<{ queued: boolean }> {
  const jobId = `feed-${job.feedId}`;
  const existing = await feedQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    // Zaten sırada/işleniyor → çift çalıştırma yapma.
    if (state === "waiting" || state === "active" || state === "delayed" || state === "paused" || state === "waiting-children") {
      return { queued: false };
    }
    // completed / failed / unknown → kalıntıyı temizle ki aynı jobId yeniden eklenebilsin.
    try { await existing.remove(); } catch { /* aktif/kilitliyse remove atar; yukarıda ele alındı */ }
  }
  await feedQueue.add("run", job, {
    jobId,
    removeOnComplete: 200, removeOnFail: 100,
    attempts: 1,
  });
  return { queued: true };
}
