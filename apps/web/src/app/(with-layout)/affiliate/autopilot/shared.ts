import { connection, WORKER_HEARTBEAT_KEY } from "@/lib/feeds/queue";
import { autopilotQueueView, type AutopilotQueueView } from "@/lib/affiliate/autopilotQueue";

export interface WorkerView extends AutopilotQueueView { lastBeat: number | null; alive: boolean; reachable: boolean }

/** İşçi canlılığı (30 sn'lik Redis sinyali) + bu hesabın kuyruğu. Redis yoksa sayfa yine açılır. */
export async function loadWorkerView(tenantId: string): Promise<WorkerView> {
  try {
    const [beat, queue] = await Promise.all([connection.get(WORKER_HEARTBEAT_KEY), autopilotQueueView(tenantId)]);
    const lastBeat = beat ? Number(beat) : null;
    return { ...queue, lastBeat, alive: !!lastBeat && Date.now() - lastBeat < 45_000, reachable: true };
  } catch {
    return { active: [], waiting: [], lastBeat: null, alive: false, reachable: false };
  }
}
