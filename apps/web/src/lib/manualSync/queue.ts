import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

/** Feed'siz (manuel + site-only devralınan) ürünleri sitelere + pazaryerlerine periyodik push işi. */
export interface ManualSyncJob { tenantId: string; trigger: "manual" | "scheduled" }
export const MANUAL_SYNC_QUEUE = "manual-sync-runs";
export const manualSyncQueue = new Queue<ManualSyncJob>(MANUAL_SYNC_QUEUE, { connection });

export async function enqueueManualSync(job: ManualSyncJob): Promise<{ queued: boolean }> {
  await manualSyncQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
  return { queued: true };
}
