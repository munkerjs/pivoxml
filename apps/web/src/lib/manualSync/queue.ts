import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

/** Feed'siz (manuel + site-only devralınan) ürünleri sitelere + pazaryerlerine push işi.
 *  scope="feedless" (varsayılan): periyodik cron. scope="all": fiyat kuralı değişince
 *  yayındaki TÜM ürünleri arka planda yeniden fiyatlandır (uzun süren kanal çağrılarını
 *  web isteğinden ayır → modal donmasın). */
export interface ManualSyncJob { tenantId: string; trigger: "manual" | "scheduled"; scope?: "feedless" | "all"; channelId?: string }
export const MANUAL_SYNC_QUEUE = "manual-sync-runs";
export const manualSyncQueue = new Queue<ManualSyncJob>(MANUAL_SYNC_QUEUE, { connection });

export async function enqueueManualSync(job: ManualSyncJob): Promise<{ queued: boolean }> {
  const opts: { jobId?: string; removeOnComplete: number; removeOnFail: number } = { removeOnComplete: 50, removeOnFail: 50 };
  // scope="all" / kanal-bazlı işi tekilleştir: hızlı ard arda tetikleme aynı yayınları defalarca
  // senkronlamasın. Kanal-bazlı iş kanal başına (farklı siteler eşzamanlı koşabilir), scope="all" tenant
  // başına dedup edilir. Bekleyen/çalışan varsa atla; bitmiş kalıntıyı temizle ki jobId yeniden eklenebilsin.
  const dedupKey = job.channelId
    ? `manual-sync-ch-${job.tenantId}-${job.channelId}`
    : job.scope === "all" ? `manual-sync-all-${job.tenantId}` : null;
  if (dedupKey) {
    const existing = await manualSyncQueue.getJob(dedupKey);
    if (existing) {
      const state = await existing.getState();
      if (state === "waiting" || state === "active" || state === "delayed") return { queued: false };
      try { await existing.remove(); } catch { /* aktif/kilitliyse yukarıda ele alındı */ }
    }
    opts.jobId = dedupKey;
  }
  await manualSyncQueue.add("run", job, opts);
  return { queued: true };
}
