import { Queue } from "bullmq";
import { connection } from "../feeds/queue";
import type { MscMarginType } from "@velocity/db";
import type { PublishPlan } from "../msc/planTypes";
import type { PublishAttribute } from "../msc/publishTypes";

/** Arka-plan toplu yayın işi: İşlem Bekleyenler'den seçilen (ayıklanmış) ürünleri bir WooCommerce sitesine
 *  otomatik-kategori planıyla açar. 50k ölçek → web isteğinde değil worker'da; canlı ilerleme Redis'te. */
export interface BulkPublishJob {
  tenantId: string;
  channelId: string;
  mscIds: string[];
  plan: PublishPlan;
  opts?: { marginType?: MscMarginType; marginValue?: number; taxClass?: string; featured?: boolean; attributes?: PublishAttribute[] };
}
export const BULK_PUBLISH_QUEUE = "bulk-publish-runs";
export const bulkPublishQueue = new Queue<BulkPublishJob>(BULK_PUBLISH_QUEUE, { connection });

/** İş kilidi hâlâ canlı mı? (BullMQ lockRenewTime) — "active" tek başına çalışıyor demek değil;
 *  worker deploy/çökme ile ORPHAN takılabilir. Kilit TTL>0 → gerçekten işleniyor. Şüphede true. */
async function isJobLockAlive(jobId: string): Promise<boolean> {
  try { return (await connection.pttl(`bull:${BULK_PUBLISH_QUEUE}:${jobId}:lock`)) > 0; } catch { return true; }
}

/** Kanal başına TEK toplu yayın işi (dedup): aynı siteye eşzamanlı iki toplu yayın karışmasın. Zaten
 *  çalışıyorsa {queued:false}. Bitmiş/orphan kalıntı temizlenip yeniden eklenir. progressKey = kanal. */
export async function enqueueBulkPublish(job: BulkPublishJob): Promise<{ queued: boolean }> {
  const jobId = `bulk-publish-${job.tenantId}-${job.channelId}`;
  const existing = await bulkPublishQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "active") {
      if (await isJobLockAlive(jobId)) return { queued: false };
      try { await existing.remove(); } catch { /* kilit yarışı: stalled-checker toparlar */ }
    } else if (state === "waiting" || state === "delayed") {
      return { queued: false };
    } else {
      try { await existing.remove(); } catch { /* completed/failed kalıntısı */ }
    }
  }
  const opts: { jobId: string; removeOnComplete: number; removeOnFail: number } = { jobId, removeOnComplete: 20, removeOnFail: 20 };
  await bulkPublishQueue.add("run", job, opts);
  return { queued: true };
}
