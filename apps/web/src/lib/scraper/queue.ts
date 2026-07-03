import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

export interface ScrapeJob { tenantId: string; targetId: string; trigger: "manual" | "scheduled" }
export const SCRAPE_QUEUE = "scrape-runs";
export const scrapeQueue = new Queue<ScrapeJob>(SCRAPE_QUEUE, { connection });

export async function enqueueScrape(job: ScrapeJob): Promise<{ queued: boolean }> {
  await scrapeQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
  return { queued: true };
}
