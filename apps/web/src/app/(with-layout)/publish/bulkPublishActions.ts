"use server";
import { listAllMscIds, countAllMscIds, getChannelCredentials, mscPublishPreflight, type MscFilters, type MscMarginType, type PublishPreflight } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueBulkPublish } from "@/lib/bulkPublish/queue";
import { readBulkPublishProgress, writeBulkPublishProgress, setBulkPublishCancel, clearBulkPublishCancel, type BulkPublishProgress } from "@/lib/bulkPublish/progress";
import type { PublishPlan } from "@/lib/msc/planTypes";
import type { PublishAttribute } from "@/lib/msc/publishTypes";

// Güvenlik tavanı = 50k. Server-action gövde sınırı 16mb; her ürün payload'da 3× geçer (mscIds + productCat
// key + productBrand key) ≈ 130B → 50k ≈ ~7MB (sınır içinde). 100k limitin ötesine taşabilirdi.
const MAX_BULK = 50_000;

/** Toplu yayın YALNIZ İşlem Bekleyenler'i (sold:no) + çöpte olmayanı hedefler — başka sekmeden çağrılsa bile
 *  yayında/satılmış/çöp ürünü yanlışlıkla yeniden basmasın. Stok koşulunu UI stockMin ile geçirir. */
function safeFilters(f: MscFilters): MscFilters { return { ...f, sold: "no", trashed: undefined }; }

/** "Tümünü seç (eşleşen N)" için filtreye uyan sayı. */
export async function countMatchingForPublish(filters: MscFilters, search?: string, excludeIds?: string[]): Promise<{ count: number }> {
  const tid = await currentTenantId();
  if (!tid) return { count: 0 };
  return { count: await countAllMscIds(tid, safeFilters(filters), search, excludeIds) };
}

/** Filtreye uyan TÜM id'ler (ayıklananlar hariç), güvenlik tavanıyla. Plan kurmak + yayınlamak için. */
export async function resolveMatchingIdsForPublish(filters: MscFilters, search?: string, excludeIds?: string[]): Promise<{ ids: string[]; capped: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ids: [], capped: false };
  const ids = await listAllMscIds(tid, safeFilters(filters), search, { excludeIds, limit: MAX_BULK });
  return { ids, capped: ids.length >= MAX_BULK };
}

export interface BulkPublishOpts { marginType?: MscMarginType; marginValue?: number; taxClass?: string; featured?: boolean; attributes?: PublishAttribute[] }

/** Arka-plan toplu yayını başlat (kuyruğa ekle). Woo-only; kanal başına tek iş (zaten çalışıyorsa reddeder). */
export async function startBulkPublish(channelId: string, mscIds: string[], plan: PublishPlan, opts?: BulkPublishOpts): Promise<{ ok: boolean; queued?: boolean; total?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!channelId || !mscIds.length) return { ok: false, error: "Ürün/kanal seçilmedi." };
  if (mscIds.length > MAX_BULK) return { ok: false, error: `Tek seferde en fazla ${MAX_BULK.toLocaleString("tr")} ürün yayınlanabilir. Filtreyle daraltıp partiler halinde yayınlayın.` };
  // Kanalı id ile doğrula (listeleme cap'ine takılmasın): var mı + WooCommerce mi.
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore") return { ok: false, error: "Toplu yayın SmartStore'da kullanılamaz — ürün detayındaki SmartStore yayınını kullanın." };
  const r = await enqueueBulkPublish({ tenantId: tid, channelId, mscIds, plan, opts });
  if (!r.queued) return { ok: false, error: "Bu siteye ait bir toplu yayın zaten çalışıyor. Bitmesini bekleyin." };
  // Bayat iptal bayrağını YENİ iş kabul edilince (kuyruğa girmeden) temizle — worker başında DEĞİL. Aksi halde
  // iş "sırada" (queued) beklerken kullanıcı İptal'e basarsa, worker açıldığında bayrağı silip iptali yutardı.
  await clearBulkPublishCancel(tid, channelId).catch(() => {});
  // İlk "queued" durumunu yaz → panel hemen "sırada" gösterir + önceki koşunun bayat done/error'ını temizler.
  await writeBulkPublishProgress(tid, channelId, {
    state: "queued", total: mscIds.length, processed: 0, published: 0, failed: 0,
    createdCats: 0, createdBrands: 0, startedAt: 0, finishedAt: null, current: null, failures: [],
  }).catch(() => {});
  return { ok: true, queued: true, total: mscIds.length };
}

/** TEST (kuru çalıştırma): WooCommerce'e HİÇBİR ŞEY yazmadan, seçili ürünlerin yayın ön-kontrolünü döner
 *  (veri kalitesi + bu kanalda zaten-yayında). Gerçek sonucu değil, ÖN-GÖRÜYÜ özetler. */
export async function simulateBulkPublish(channelId: string, mscIds: string[]): Promise<{ ok: boolean; preflight?: PublishPreflight; channelType?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!channelId || !mscIds.length) return { ok: false, error: "Ürün/kanal seçilmedi." };
  const capped = mscIds.length > MAX_BULK ? mscIds.slice(0, MAX_BULK) : mscIds;
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const preflight = await mscPublishPreflight(tid, capped, channelId);
  return { ok: true, preflight, channelType: c.type };
}

/** Çalışan toplu yayını İPTAL et — Redis bayrağı; worker döngülerde okuyup güvenle durur (yarım kalır, geri almaz). */
export async function cancelBulkPublish(channelId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid || !channelId) return { ok: false };
  await setBulkPublishCancel(tid, channelId);
  return { ok: true };
}

/** İlerleme paneli için — kanal başına canlı durum. */
export async function getBulkPublishProgress(channelId: string): Promise<BulkPublishProgress | null> {
  const tid = await currentTenantId();
  if (!tid || !channelId) return null;
  return readBulkPublishProgress(tid, channelId);
}
