import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

/** Feed'siz (manuel + site-only devralınan) ürünleri sitelere + pazaryerlerine push işi.
 *  scope="feedless" (varsayılan): periyodik cron. scope="all": fiyat kuralı değişince
 *  yayındaki TÜM ürünleri arka planda yeniden fiyatlandır (uzun süren kanal çağrılarını
 *  web isteğinden ayır → modal donmasın). */
export interface ManualSyncJob { tenantId: string; trigger: "manual" | "scheduled"; scope?: "feedless" | "all"; channelId?: string }
export const MANUAL_SYNC_QUEUE = "manual-sync-runs";
export const manualSyncQueue = new Queue<ManualSyncJob>(MANUAL_SYNC_QUEUE, { connection });

/** Bir işin kilidi Redis'te hâlâ canlı mı? Worker bir işi işlerken kilidini periyodik yeniler
 *  (BullMQ lockRenewTime). Kilit TTL'i > 0 ise iş GERÇEKTEN işleniyor; -2 (yok) / -1 (TTL'siz)
 *  ise iş "active" kümesinde takılı kalmış bir ORPHAN'dır (worker deploy/çökme ile ortada bıraktı).
 *  Şüphede kalırsak `true` döneriz → mükerrer başlatmaktansa "çalışıyor" demek daha güvenli. */
async function isJobLockAlive(jobId: string): Promise<boolean> {
  try {
    const ttl = await connection.pttl(`bull:${MANUAL_SYNC_QUEUE}:${jobId}:lock`);
    return ttl > 0;
  } catch { return true; }
}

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
      // "active" tek başına "çalışıyor" demek DEĞİL: worker deploy/çökme ile işi ortada bıraktıysa
      // iş "active" kümesinde ORPHAN olarak takılı kalır ve buton sonsuza dek "zaten çalışıyor" der.
      // Kilit canlıysa gerçekten işleniyordur (atla); kilit düşmüşse orphan → temizle, yeniden ekle.
      if (state === "active") {
        if (await isJobLockAlive(dedupKey)) return { queued: false };
        try { await existing.remove(); } catch { /* kilit yarışı: stalled-checker toparlayacak */ }
      } else if (state === "waiting" || state === "delayed") {
        return { queued: false }; // zaten sırada — tekrar eklemenin anlamı yok
      } else {
        try { await existing.remove(); } catch { /* completed/failed kalıntısı */ }
      }
    }
    opts.jobId = dedupKey;
  }
  await manualSyncQueue.add("run", job, opts);
  return { queued: true };
}
