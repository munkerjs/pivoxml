// Affiliate Otopilot kuyruğu (worker, affiliate-autopilot-runs). Otomasyon başına tek iş. Tekrar-güvenli: her ürün kaldığı aşamadan
// ilerler, Woo SKU ile eşleşir → deploy işi kesse de yeniden koşmak güvenli (maxStalledCount 1, deploy'u bekletmez).
import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";

export interface AutopilotJob { tenantId: string; autopilotId: string; trigger: "scheduled" | "manual" }
export const AUTOPILOT_QUEUE = "affiliate-autopilot-runs";
export const autopilotQueue = new Queue<AutopilotJob, void, "run">(AUTOPILOT_QUEUE, { connection: connection as unknown as ConnectionOptions });

const jobIdFor = (autopilotId: string) => `autopilot-${autopilotId}`;

/** Aynı otomasyonun işi bekliyor ya da gerçekten çalışıyorsa yeni iş eklenmez. */
export async function enqueueAutopilot(job: AutopilotJob): Promise<{ queued: boolean }> {
  const jobId = jobIdFor(job.autopilotId);
  const existing = await autopilotQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "waiting" || state === "delayed") return { queued: false };
    if (state === "active") {
      let alive = true;
      try { alive = (await connection.pttl(`bull:${AUTOPILOT_QUEUE}:${jobId}:lock`)) > 0; } catch { /* canlı say */ }
      if (alive) return { queued: false };
    }
    try { await existing.remove(); } catch { /* kilit yarışı: kuyruk toparlar */ }
  }
  await autopilotQueue.add("run", job, { jobId, removeOnComplete: true, removeOnFail: true });
  return { queued: true };
}

export interface AutopilotQueueView { active: string[]; waiting: string[] }
/** Bu hesabın çalışan ve bekleyen otomasyonları. */
export async function autopilotQueueView(tenantId: string): Promise<AutopilotQueueView> {
  const [active, waiting] = await Promise.all([autopilotQueue.getActive(), autopilotQueue.getWaiting()]);
  const ids = (list: { data: AutopilotJob }[]) => list.filter((j) => j.data.tenantId === tenantId).map((j) => j.data.autopilotId);
  return { active: ids(active), waiting: ids(waiting) };
}
