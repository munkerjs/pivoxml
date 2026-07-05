import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

export interface VisibilityJob { tenantId: string; targetId: string; trigger: "manual" | "scheduled" }
export const VISIBILITY_QUEUE = "ai-visibility-runs";
export const visibilityQueue = new Queue<VisibilityJob>(VISIBILITY_QUEUE, { connection });

export async function enqueueVisibility(job: VisibilityJob): Promise<{ queued: boolean }> {
  await visibilityQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
  return { queued: true };
}
