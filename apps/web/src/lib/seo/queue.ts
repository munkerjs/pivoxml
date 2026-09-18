import { Queue, type ConnectionOptions } from "bullmq";
import { listDueSeoItems } from "@velocity/db";
import { connection } from "../feeds/queue";
export const SEO_QUEUE = "seo-content-runs";
export interface SeoJob {
  tenantId: string;
  itemId: string;
}
export const seoQueue = new Queue<SeoJob, void, "step">(SEO_QUEUE, {
  connection: connection as unknown as ConnectionOptions,
});
export async function scheduleSeoPlans(): Promise<number> {
  const due = await listDueSeoItems(100);
  let count = 0;
  for (const item of due) {
    const jobId = `seo-${item.id}`;
    if (await seoQueue.getJob(jobId)) continue;
    await seoQueue.add(
      "step",
      { tenantId: item.tenantId, itemId: item.id },
      { jobId, removeOnComplete: true, removeOnFail: true, attempts: 1 }
    );
    count++;
  }
  return count;
}
