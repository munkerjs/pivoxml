import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

export interface BlogJob { tenantId: string; planId: string; trigger: "manual" | "scheduled" }
export const BLOG_QUEUE = "blog-generate";
export const blogQueue = new Queue<BlogJob>(BLOG_QUEUE, { connection });

export async function enqueueBlogGenerate(job: BlogJob): Promise<{ queued: boolean }> {
  await blogQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50, attempts: 1 });
  return { queued: true };
}
