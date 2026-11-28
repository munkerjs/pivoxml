"use server";
// Pazaryeri mağaza aynası (tüm ürünler) — okuma, "Yenile", eşleştirme (panel kartı ↔ pazaryeri ürünü) ve gönderim zamanlaması.
import {
  getMpStoreSync, getMpStoreSummary, listMpStoreGrid, getMpStoreProduct, listMpStoreStrongSuggestions, getMasterStockCard, getPublication,
  findPublicationByExternalSku, upsertPublication, setPublicationResult, deletePublication, insertSyncLogs, listMscPublishTargets,
  getChannel, setChannelSettings, countChannelPendingSync, listPendingMscIdsForChannel, countMpAutoPrices,
  type MpStoreFilter, type MpStoreRow, type MpStoreSummary, type MpStoreSyncState, type MscPublishTarget,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { refreshMpStore } from "@/lib/marketplace/storeMirror";
import { getMpStoreProgress, type MpStoreProgress } from "@/lib/marketplace/storeProgress";
import { normalizeBuybox, type BuyboxSettings } from "@/lib/marketplace/buyboxPricing";
import { runBuyboxPricing } from "@/lib/marketplace/buyboxRun";
import { normalizeCommissionPricing, type CommissionPricing } from "@/lib/marketplace/commissionPricing";
import { runCommissionPricing } from "@/lib/marketplace/commissionPricingRun";
import { isMarketplace } from "@/lib/marketplace/registry";
import { marketplaceQuantity, marketplaceSalePrice, syncManyPublished, syncPublishedPricesFor } from "@/lib/msc/publishCore";
import { mpScheduleNext, normalizeMpSchedule, type MpSchedule } from "@/lib/marketplace/schedule";
import type { DataGridQuery } from "@/components/Common/DataGrid";

const STALE_MS = 30 * 60_000;

export interface MpStoreOverview { sync: MpStoreSyncState | null; summary: MpStoreSummary & { brands: string[]; categories: string[] } }
export type { MpStoreProgress };

/** Yenileme ilerlemesi (pencere 1,5 sn'de bir sorar — hafif: yalnız Redis + tek satır). */
export async function getMpStoreProgressAction(channelId: string): Promise<{ progress: MpStoreProgress | null; sync: MpStoreSyncState | null }> {
  const tid = await currentTenantId();
  if (!tid) return { progress: null, sync: null };
  const [progress, sync] = await Promise.all([getMpStoreProgress(channelId), getMpStoreSync(tid, channelId)]);
  return { progress, sync };
}

export async function getMpStoreOverview(channelId: string): Promise<MpStoreOverview | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const [sync, summary] = [await getMpStoreSync(tid, channelId), await getMpStoreSummary(tid, channelId)];
  return { sync, summary };
}

export async function listMpStoreGridAction(channelId: string, q: DataGridQuery, filter: MpStoreFilter): Promise<{ rows: MpStoreRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listMpStoreGrid(tid, channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter, sort: q.sorting[0], filter });
}

/** Tazelemeyi ARKA PLANDA başlatır (2.500 ürün ≈ 6 sn + buybox ≈ 40 sn); istemci durumu getMpStoreOverview ile izler.
 *  force=false → yalnız liste 30 dk'dan eskiyse (sayfa açılışında kendiliğinden tazeleme). */
export async function refreshMpStoreAction(channelId: string, force = true): Promise<{ ok: boolean; started: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, started: false, error: "Oturum yok." };
  const s = await getMpStoreSync(tid, channelId);
  if (s?.runningSince && Date.now() - Date.parse(s.runningSince) < 15 * 60_000) return { ok: true, started: false };
  if (!force && s?.syncedAt && Date.now() - Date.parse(s.syncedAt) < STALE_MS) return { ok: true, started: false };
  void refreshMpStore(tid, channelId).catch(() => {});
  return { ok: true, started: true };
}

// ————————————————————————————————— Eşleştirme —————————————————————————————————

async function mpChannel(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  if (!ch || !isMarketplace(ch.type)) return null;
  return { tid, ch };
}

export interface MpMatchPreview {
  ok: boolean; error?: string;
  mp?: { title: string; price: number | null; stock: number; status: string };
  panel?: { name: string; sku: string | null; barcode: string | null; price: number; stock: number };
}

/** Eşleştirmeden önce: pazaryerindeki fiyat/stok ↔ eşleşince gönderilecek panel fiyat/stok. */
export async function previewMpMatch(channelId: string, barcode: string, mscId: string): Promise<MpMatchPreview> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  const [p, msc] = [await getMpStoreProduct(m.tid, channelId, barcode), await getMasterStockCard(m.tid, mscId)];
  if (!p) return { ok: false, error: "Ürün pazaryeri listesinde yok — listeyi yenileyin." };
  if (!msc || msc.deletedAt) return { ok: false, error: "Kart bulunamadı." };
  return {
    ok: true,
    mp: { title: p.title, price: p.salePrice, stock: p.quantity, status: p.status },
    panel: { name: msc.name, sku: msc.sku ?? null, barcode: msc.barcode ?? null, price: marketplaceSalePrice(msc, null), stock: marketplaceQuantity(msc, 0, null) },
  };
}

/** Bağlantıyı kurar (pazaryerine ürün AÇMAZ). Kart başka barkoda / barkod başka karta bağlıysa reddeder. */
async function linkOne(tid: string, channelId: string, barcode: string, mscId: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const p = await getMpStoreProduct(tid, channelId, barcode);
  if (!p) return { ok: false, error: "Ürün pazaryeri listesinde yok — listeyi yenileyin." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc || msc.deletedAt) return { ok: false, error: "Kart bulunamadı." };
  const byBarcode = await findPublicationByExternalSku(tid, channelId, barcode);
  if (byBarcode && byBarcode.mscId !== mscId) return { ok: false, error: "Bu pazaryeri ürünü zaten başka bir karta bağlı." };
  const existing = await getPublication(tid, mscId, channelId);
  if (existing?.externalSku && existing.externalSku !== barcode && existing.status !== "removed") return { ok: false, error: `Bu kart bu pazaryerinde zaten ${existing.externalSku} barkoduna bağlı.` };
  await upsertPublication(tid, { mscId, channelId, externalSku: barcode, updateFields: existing?.updateFields ?? null });
  const pub = await getPublication(tid, mscId, channelId);
  if (pub) await setPublicationResult(tid, pub.id, { status: "published", lastPublishedAt: new Date() });
  await insertSyncLogs(tid, [{ channelId, mscId, sku: barcode, action: "link", source: "manual", note: `${note}: ${p.title.slice(0, 80)}` }]).catch(() => {});
  return { ok: true };
}

/** Tek ürün eşleştir + paneldeki fiyat/stoğu HEMEN gönder (elle işlem → zamanlamayı beklemez). */
export async function matchMpStoreProduct(channelId: string, barcode: string, mscId: string): Promise<{ ok: boolean; error?: string; sent?: boolean; sendError?: string }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  const r = await linkOne(m.tid, channelId, barcode, mscId, "Panelden eşleştirildi");
  if (!r.ok) return r;
  try {
    const s = await syncPublishedPricesFor(m.tid, mscId, "manual", channelId);
    return { ok: true, sent: s.updated > 0, sendError: s.failed ? (s.error ?? "Gönderilemedi — Gönderim Geçmişi'ne bakın.") : undefined };
  } catch (e) { return { ok: true, sent: false, sendError: (e as Error).message }; }
}

/** Barkod/SKU'su birebir tutan önerilerin hepsini (ya da seçilenleri) eşleştirir; fiyat/stok tek toplu istekle gider. */
export async function matchStrongSuggestions(channelId: string, barcodes?: string[]): Promise<{ ok: boolean; linked: number; failed: number; sent: number; error?: string }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, linked: 0, failed: 0, sent: 0, error: "Pazaryeri bulunamadı." };
  const list = await listMpStoreStrongSuggestions(m.tid, channelId, barcodes);
  const ids: string[] = [];
  let failed = 0;
  for (const s of list.slice(0, 1000)) {
    const r = await linkOne(m.tid, channelId, s.barcode, s.mscId, "Toplu eşleştirildi (barkod/SKU)").catch(() => ({ ok: false }));
    if (r.ok) ids.push(s.mscId); else failed++;
  }
  let sent = 0;
  if (ids.length) {
    try { sent = (await syncManyPublished(m.tid, ids, "manual", undefined, channelId, "mp-match")).updated; } catch { /* bekleyen kalır, drain/zamanlama gönderir */ }
  }
  return { ok: true, linked: ids.length, failed, sent };
}

/** Eşleşmeyi kaldırır — pazaryerindeki ürüne DOKUNMAZ (fiyat/stok gönderimi durur). */
export async function unlinkMpStoreProduct(channelId: string, barcode: string): Promise<{ ok: boolean; error?: string }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  const pub = await findPublicationByExternalSku(m.tid, channelId, barcode);
  if (!pub) return { ok: false, error: "Bağlantı bulunamadı." };
  await deletePublication(m.tid, pub.id);
  await insertSyncLogs(m.tid, [{ channelId, mscId: pub.mscId, sku: barcode, action: "link", source: "manual", note: "Eşleştirme kaldırıldı (pazaryerindeki ürüne dokunulmadı)" }]).catch(() => {});
  return { ok: true };
}

/** Elle eşleştirme için kart arama (ad / SKU / barkod). */
export async function searchMatchCards(channelId: string, q: string): Promise<MscPublishTarget[]> {
  const m = await mpChannel(channelId);
  if (!m || !q.trim()) return [];
  return listMscPublishTargets(m.tid, channelId, { q: q.trim() }, 0, 20);
}

// ————————————————————————————————— Gönderim zamanlaması —————————————————————————————————

export interface MpScheduleView { schedule: MpSchedule; lastRun: string | null; next: string | null; pending: number }

export async function getMpScheduleAction(channelId: string): Promise<MpScheduleView | null> {
  const m = await mpChannel(channelId);
  if (!m) return null;
  const st = m.ch.settings ?? {};
  const schedule = normalizeMpSchedule(st.mpSchedule);
  const lastRun = st.mpScheduleLastRun ?? null;
  const next = mpScheduleNext(schedule, lastRun);
  return { schedule, lastRun, next: next ? new Date(next).toISOString() : null, pending: await countChannelPendingSync(m.tid, channelId).catch(() => 0) };
}

export async function saveMpScheduleAction(channelId: string, input: MpSchedule): Promise<{ ok: boolean; error?: string; view?: MpScheduleView }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  const s = normalizeMpSchedule(input);
  if (input.mode === "times" && s.mode !== "times") return { ok: false, error: "En az bir geçerli saat girin (ör. 09:00)." };
  // "Belirli saatlerde"ye geçerken son tur = şimdi: geçmiş saat dilimi hemen tetiklenmesin, ilk tur bir sonraki saatte.
  await setChannelSettings(m.tid, channelId, { mpSchedule: s, mpScheduleLastRun: new Date().toISOString() });
  return { ok: true, view: (await getMpScheduleAction(channelId)) ?? undefined };
}

/** Bekleyen fiyat/stok değişikliklerini şimdi gönderir (arka planda). */
export async function sendMpPendingNow(channelId: string): Promise<{ ok: boolean; count: number; error?: string }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, count: 0, error: "Pazaryeri bulunamadı." };
  const ids = await listPendingMscIdsForChannel(channelId, 5000);
  if (ids.length) void (async () => {
    for (let i = 0; i < ids.length; i += 500) await syncManyPublished(m.tid, ids.slice(i, i + 500), "manual", undefined, channelId, "mp-send-now").catch(() => {});
  })();
  return { ok: true, count: ids.length };
}

// ————————————————————————————————— Buybox otomatik fiyat (0204) —————————————————————————————————

export interface MpBuyboxView { settings: BuyboxSettings; active: number; lastAt: string | null }

export async function getMpBuyboxAction(channelId: string): Promise<MpBuyboxView | null> {
  const m = await mpChannel(channelId);
  if (!m) return null;
  const st = await countMpAutoPrices(m.tid, channelId).catch(() => ({ active: 0, lastAt: null }));
  return { settings: normalizeBuybox((m.ch.settings as { mpBuybox?: unknown } | null)?.mpBuybox), ...st };
}

/** Ayarı kaydeder ve turu HEMEN arka planda çalıştırır (açıldıysa fiyatlar hesaplanır, kapatıldıysa normal fiyata dönülür). */
export async function saveMpBuyboxAction(channelId: string, input: BuyboxSettings): Promise<{ ok: boolean; error?: string; view?: MpBuyboxView }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  if (m.ch.type !== "trendyol") return { ok: false, error: "Buybox otomatik fiyatı yalnız Trendyol'da var." };
  const s = normalizeBuybox(input);
  await setChannelSettings(m.tid, channelId, { mpBuybox: s });
  void runBuyboxPricing(m.tid, channelId).catch(() => {});
  return { ok: true, view: (await getMpBuyboxAction(channelId)) ?? undefined };
}

// ————————————————————————————————— Komisyona göre fiyat —————————————————————————————————

export async function getMpCommissionPricingAction(channelId: string): Promise<CommissionPricing | null> {
  const m = await mpChannel(channelId);
  if (!m) return null;
  return normalizeCommissionPricing((m.ch.settings as { mpCommissionPricing?: unknown } | null)?.mpCommissionPricing);
}

/** Kaydeder; açıksa turu hemen çalıştırır (ardından buybox kararı yeni fiyata göre yenilenir). */
export async function saveMpCommissionPricingAction(channelId: string, input: CommissionPricing): Promise<{ ok: boolean; error?: string; changed?: number; checked?: number; skipped?: number }> {
  const m = await mpChannel(channelId);
  if (!m) return { ok: false, error: "Pazaryeri bulunamadı." };
  if (m.ch.type !== "trendyol") return { ok: false, error: "Komisyona göre fiyat yalnız Trendyol'da var." };
  const s = normalizeCommissionPricing(input);
  await setChannelSettings(m.tid, channelId, { mpCommissionPricing: s });
  if (!s.enabled) return { ok: true };
  try {
    const r = await runCommissionPricing(m.tid, channelId);
    void runBuyboxPricing(m.tid, channelId).catch(() => {});
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: `Fiyatlar hesaplanamadı: ${(e as Error).message}` }; }
}
