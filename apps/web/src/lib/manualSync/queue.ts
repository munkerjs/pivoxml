import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

/** Feed'siz (manuel + site-only devralınan) ürünleri sitelere + pazaryerlerine push işi.
 *  scope="feedless" (varsayılan): periyodik cron. scope="all": fiyat kuralı değişince
 *  yayındaki TÜM ürünleri arka planda yeniden fiyatlandır (uzun süren kanal çağrılarını
 *  web isteğinden ayır → modal donmasın). */
export interface ManualSyncJob { tenantId: string; trigger: "manual" | "scheduled"; scope?: "feedless" | "all" }
export const MANUAL_SYNC_QUEUE = "manual-sync-runs";
export const manualSyncQueue = new Queue<ManualSyncJob>(MANUAL_SYNC_QUEUE, { connection });

export async function enqueueManualSync(job: ManualSyncJob): Promise<{ queued: boolean }> {
  const opts: { jobId?: string; removeOnComplete: number; removeOnFail: number } = { removeOnComplete: 50, removeOnFail: 50 };
  // scope="all" işi tenant başına tekilleştir: hızlı ard arda kural kayıtları tüm yayını
  // defalarca senkronlamasın. Bekleyen/çalışan varsa atla; bitmiş kalıntıyı temizle ki
  // aynı jobId yeniden eklenebilsin.
  if (job.scope === "all") {
    const jobId = `manual-sync-all-${job.tenantId}`;
    const existing = await manualSyncQueue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state === "waiting" || state === "active" || state === "delayed") return { queued: false };
      try { await existing.remove(); } catch { /* aktif/kilitliyse yukarıda ele alındı */ }
    }
    opts.jobId = jobId;
  }
  await manualSyncQueue.add("run", job, opts);
  return { queued: true };
}
