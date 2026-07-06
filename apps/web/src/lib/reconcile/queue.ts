import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

export interface ReconcileJob { tenantId: string; channelId: string }
export const RECONCILE_QUEUE = "reconcile-scan";
export const reconcileQueue = new Queue<ReconcileJob>(RECONCILE_QUEUE, { connection });

export async function enqueueReconcile(job: ReconcileJob): Promise<{ queued: boolean }> {
  await reconcileQueue.add("scan", job, { removeOnComplete: 20, removeOnFail: 20 });
  return { queued: true };
}
