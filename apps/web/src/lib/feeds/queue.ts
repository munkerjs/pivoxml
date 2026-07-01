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

/** Aynı feed kuyrukta beklerken tekrar eklenmesin diye jobId = feed-<id> (BullMQ ':' kabul etmez). */
export async function enqueueFeedRun(job: FeedRunJob): Promise<void> {
  await feedQueue.add("run", job, {
    jobId: `feed-${job.feedId}`,
    removeOnComplete: 200, removeOnFail: 100,
    attempts: 1,
  });
}
