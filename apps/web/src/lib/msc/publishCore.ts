import { getExcelOfferForPublication, getMscBundle, listMscIdsWithActiveBundle } from "@velocity/db";
import { applyExcelOffer, excelOfferMeta, requireExcelOfferSupport } from "../excelManagement/runtime";
import { personalizationMetaFor } from "../personalization/schema";
import { bulkOrderMetaFor } from "../bulkOrder/schema";
import { describeSyncValues } from "../syncMonitor/changes";
import type { MonitorRunItem } from "../syncMonitor/state";
import { SyncObservation } from "../syncMonitor/telemetry";
import { contentPolicyFor, restrictForPivoseo, PIVOSEO_SKIP_META, type ContentPolicy } from "../channels/pivoseo";
import { pushBundlePrices } from "./bundleSync";
import { normalizeMscVideos, videosHash, VIDEO_META } from "./videos";
import { resolveSiteVideos, type SiteVideosResult } from "./videoPush";
import { notePriceStock, noteProductsChanged } from "../siteFeeds/notify";
import { mpShouldHold, normalizeMpSchedule, type MpSchedule } from "../marketplace/schedule";
// MSC yayın/senkron ortak çekirdeği — OTURUMDAN BAĞIMSIZ (tid parametreyle gelir).
// Hem server action'lar (publishActions.ts) hem worker (feed pipeline) buradan çağırır.
// Fiyat/stok/alan-süzme mantığı TEK yerde durur ki her platformda (Woo, Smart, gelecekteki) aynı davransın.
import {
  getSyncMonitorTargets, getSupplier, getChannelCredentials, getChannel, getMasterStockCard, getPublication, listPublicationsForMsc, listActivePricingRules, setPublicationResult, completePublicationSync,
  clearPublicationPending, bumpPublicationSyncAttempt, markPublicationBatchFailed, markPublicationBatchDone,
  type PricingRuleRow, type ChannelCredentials, type MscRow, type PublicationRow,
} from "@velocity/db";

/** Otomatik senkronda: gönderilecek fiyat/stok, siteye SON gönderilenle aynı mı? Aynıysa push edilmez. */
/**
 * İndirim alanları (sale_price + tarih aralığı) — Google Merchant "yanlış beyan": süresi BİTMİŞ indirim tekrar
 * gönderilmez, tarihler Woo'ya da yazılır. Eskiden tarihsiz sale_price her senkronda geri geliyordu → WooCommerce
 * planlı indirimi bitirse bile normal fiyat kalıcı "üstü çizili" kalıyordu (sürekli sahte indirim).
 * İndirim yüzdesi [0,100) dışında (yanlış giriş) → indirim uygulanmaz (0/negatif fiyat Woo'da 400 ya da bedava satış).
 */
/** Kartın üretici markası (geçersiz "HP;CANON"/"Noname" → boş). Woo marka TAKSONOMİSİNE dokunmaz; yalnız meta. */
export function makerBrand(brand: string | null | undefined): string {
  return cleanBrand(brand);
}
/** Fiyat/stok senkronuyla da giden _vst_brand meta'sı → eklenti Merchant feed'i/JSON-LD üretici markasını kullanır. */
function brandMeta(msc: Pick<MscRow, "brand" | "barcode">): { key: string; value: string }[] {
  // Boş da yazılır: kart markası/barkodu silinirse/geçersizse eski değer sitede kalmasın.
  // GTIN Woo'nun global_unique_id alanına YAZILMAZ: o alan site genelinde benzersizlik ister → çakışan barkodda TÜM PUT
  // (fiyat/stok dahil) 400 olurdu. Eklenti Merchant feed'i/JSON-LD _vst_gtin meta'sını okur.
  return [{ key: "_vst_brand", value: makerBrand(msc.brand) }, { key: "_vst_gtin", value: cardGtin(msc.barcode) }];
}
/** Geçerli GTIN (8/12/13/14 hane + GS1 kontrol hanesi) ya da "". */
export function cardGtin(raw: string | null | undefined): string {
  const d = String(raw ?? "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(d.length)) return "";
  const digits = d.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check ? d : "";
}

export function saleFields(pub: Pick<PublicationRow, "saleEnabled" | "salePercent" | "saleFrom" | "saleTo">, regular: number, now = new Date()): Record<string, string> {
  const pct = parseFloat(pub.salePercent ?? "") || 0;
  const validPct = pct > 0 && pct < 100 ? pct : 0;
  const ended = !!pub.saleTo && new Date(pub.saleTo).getTime() <= now.getTime();
  // Kapatırken yalnız sale_price "" (eski davranış; boş tarih alanı göndermek WC şemasında risk).
  if (!pub.saleEnabled || !validPct || ended) return { sale_price: "" };
  // Tarihler GMT alanlarıyla, milisaniyesiz ISO (WC katı biçimi) → Istanbul'da 3 saat erken bitme olmaz.
  const gmt = (d: Date) => new Date(d).toISOString().slice(0, 19);
  return {
    sale_price: (regular * (1 - validPct / 100)).toFixed(2),
    ...(pub.saleFrom ? { date_on_sale_from_gmt: gmt(pub.saleFrom) } : {}),
    ...(pub.saleTo ? { date_on_sale_to_gmt: gmt(pub.saleTo) } : {}),
  };
}

function alreadySynced(pub: PublicationRow, price: number | null, stock: number | null): boolean {
  if (price != null) {
    const lp = pub.lastSyncedPrice == null ? null : parseFloat(pub.lastSyncedPrice);
    if (lp == null || Math.abs(lp - price) >= 0.005) return false;
  }
  if (stock != null && pub.lastSyncedStock !== stock) return false;
  return true;
}
// NOT: worker (tsx) `@/` alias'ını çözmüyor → bu zincirde relative import kullan.
import { wooRequest, wpV2Request, wooSideloadImages, vstRequest } from "../woo/client";
import { requireAskPriceSupport } from "./askPrice";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { wooSeoMeta } from "./seoMeta";
import { smartRequest } from "../smartstore/client";
// DİKKAT: worker tsx "@/" alias'ını çözmez → relative import.
import { isMarketplace, getMarketplaceAdapter } from "../marketplace/registry";
import { insertSyncLogs, createNotification, type SyncLogSource } from "@velocity/db";

/** Site push'u 404 döndü → ürün mağazadan silinmiş. Yayından düşür (draft) + geçmişe yaz + kullanıcıyı uyar.
 *  404 Monitörü XML-kaldırılanları listeler; sitede-silinenler burada bildirim + kanal Geçmişi'nde görünür. */
async function handleSiteNotFound(tid: string, pub: { id: string; channelId: string }, mscId: string, sku: string, productName: string, channelType: string): Promise<void> {
  await setPublicationResult(tid, pub.id, { wooProductId: null, wooParentId: null, mediaIds: [], videosHash: null, status: "draft", lastPublishedAt: null });
  await insertSyncLogs(tid, [{ channelId: pub.channelId, mscId, sku, action: "unpublish", source: "feed-sync", note: "Ürün sitede bulunamadı (404) — yayından düşürüldü" }]).catch(() => {});
  await createNotification(tid, { level: "warning", source: "system", title: `Ürün sitede bulunamadı: ${productName || sku}`, body: `${channelType} sitesinde ürün silinmiş görünüyor (404); yayından düşürüldü. Kanal > Geçmiş'ten görebilirsiniz.` }).catch(() => {});
}
import { computeMscPricing, type MarginType } from "./pricing";
import { applyPricingRules, type PrRule } from "./pricingRules";
import { cleanBrand } from "../merchantPolicy";
import { repriceForChannel } from "../scraper/sites";
import { toVariationPatch, wooItemPath } from "../variants/variable";

/** Kanalın eşleştirme alanına göre SmartStore OData alan adı (SKU ya da ManufacturerPartNumber). */
export const smartMatchColumn = (c: ChannelCredentials) => (c.smartMatchField === "mpn" ? "ManufacturerPartNumber" : "Sku");

/** Eşleştirmede kullanılacak değer: yayına özel externalSku > (mpn ise modelNo, değilse sku). */
export function smartMatchValue(c: ChannelCredentials, msc: MscRow, externalSku?: string | null): string {
  const own = c.smartMatchField === "mpn" ? msc.modelNo : msc.sku;
  return (externalSku && externalSku.trim()) || own || "";
}

/** SmartStore'da ürünü kanalın eşleştirme alanı (SKU/ManufacturerPartNumber) ile bulur (varsa Id döner). */
export async function smartFindProduct(c: ChannelCredentials, value: string): Promise<number | null> {
  if (!value) return null;
  const filter = encodeURIComponent(`${smartMatchColumn(c)} eq '${value.replace(/'/g, "''")}'`);
  const res = await smartRequest(c, `/Products?$filter=${filter}&$top=1&$select=Id`);
  if (!res.ok) return null;
  const j = (await res.json()) as { value?: { Id?: number }[] };
  return j.value?.[0]?.Id ?? null;
}

/** DB kural satırlarını saf motor formatına çevirir. */
export function toPrRules(rules: PricingRuleRow[]): PrRule[] {
  return rules.map((r) => ({
    id: r.id, name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));
}
type PricedMsc = { sku: string | null; category: string | null; brand: string | null; name: string };
export const prCtx = (msc: PricedMsc) => ({ sku: msc.sku ?? "", category: msc.category ?? "", brand: msc.brand ?? "", name: msc.name ?? "" });

/** MSC'nin baz fiyatlandırması (ürünün kendi liste fiyatı/kur/iskonto/marj/KDV alanları). */
export function mscPricingOf(msc: MscRow) {
  const listPrice = parseFloat(msc.listPrice ?? "") || 0;
  const fxRate = parseFloat(msc.fxRate ?? "1") || 1;
  const discounts = [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0);
  return computeMscPricing({
    listPrice, fxRate, discounts,
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });
}

/** Bir kanala giden KDV-hariç fiyat: reprice override (varsa) veya baz fiyat + kurallar. */
/** Bir WooCommerce kanalına giden canlı KDV-dahil BİRİM fiyat (regular_price ile birebir; adet-paketi bunu referans alır). */
export function channelUnitIncPrice(msc: MscRow, rules: PrRule[], channelId: string, pricesTaxInclusive: boolean): number {
  const exVat = channelExVatPrice(msc, rules, channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  return Number((pricesTaxInclusive ? exVat * (1 + vat / 100) : exVat).toFixed(2));
}

export function channelExVatPrice(msc: MscRow, rules: PrRule[], channelId: string): number {
  // 0203: otomatik fiyat SİTE BAZLI (msc.repriceByChannel); harita yoksa eski tek reprice_price tüm sitelerde (geçiş).
  // Repricing devredeyse repricePrice ZATEN nihai hedef: rakibe göre konumlanmış + min marj korumalı.
  // Üstüne fiyat kuralı (marka/kategori marjı) eklemek rakip hedefini kaydırıp repricing'i bozardı,
  // o yüzden fiyat kuralları da ATLANIR (kullanıcı kararı). Ek Kargo bu fonksiyonun dışında eklenir.
  // "Rakibin altına in" (ceiling): reprice bir TAVANDIR — sitenin kendi fiyatı (baz + o sitenin kuralları) zaten
  // daha düşükse o kalır; otomatik fiyat hiçbir sitede fiyatı YÜKSELTMEZ (siteler farklı fiyat kuralına sahip olabilir).
  const ruled = () => applyPricingRules(mscPricingOf(msc).saleExVatTRY, prCtx(msc), rules, channelId).finalExVat;
  const rp = repriceForChannel(msc, channelId);
  if (rp) return rp.mode === "ceiling" ? Math.min(rp.price, ruled()) : rp.price;
  return ruled();
}

/** SmartStore KDV-hariç ÜRÜN fiyatı: yalnız kanal fiyatı. Ek Kargo Ücreti artık fiyata EKLENMEZ —
 *  SmartStore'un kendi "AdditionalShippingCharge" (Ek Nakliye Ücreti) alanına ayrı gönderilir (bkz. smartAdditionalShipping). */
export function smartExVatPrice(msc: MscRow, rules: PrRule[], channelId: string): number {
  return channelExVatPrice(msc, rules, channelId);
}

/** SmartStore "Ek Nakliye Ücreti" (AdditionalShippingCharge). Ürünün ek kargo tutarı; ürün fiyatıyla AYNI
 *  KDV muamelesi görür (kanal KDV-dahil ise KDV'li) → müşteriye yansıyan toplam değişmez, sadece kalem ayrılır. */
export function smartAdditionalShipping(msc: MscRow, pricesTaxInclusive: boolean): number {
  const ship = parseFloat(msc.extraShipping ?? "") || 0;
  if (ship <= 0) return 0;
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  return Number((pricesTaxInclusive ? ship * (1 + vat / 100) : ship).toFixed(2));
}

/** PAZARYERİ KDV-hariç fiyatı: karttaki HAM satış fiyatı — fiyat kuralları ve repricing UYGULANMAZ. */
export function marketplaceExVatPrice(msc: MscRow): number {
  return mscPricingOf(msc).saleExVatTRY;
}

/** Pazaryerine giden KDV-DAHİL satış fiyatı: kart fiyatı (KDV dahil) × (1 + pazaryeri kâr marjı %).
 *  markupPct komisyonu karşılamak/kâr eklemek için pazaryerine özel eklenir; fiyat güncellenince buna göre yeniden gider. */
/** Kanalın gönderim zamanlaması (60 sn süreç içi önbellek; ayar değişince en geç 1 dk'da geçerli). */
const mpScheduleCache = new Map<string, { at: number; v: MpSchedule | null }>();
async function mpScheduleFor(tid: string, channelId: string): Promise<MpSchedule | null> {
  const hit = mpScheduleCache.get(channelId);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const ch = await getChannel(tid, channelId).catch(() => null);
  const raw = (ch?.settings as { mpSchedule?: unknown } | undefined)?.mpSchedule;
  const v = raw ? normalizeMpSchedule(raw) : null;
  mpScheduleCache.set(channelId, { at: Date.now(), v });
  return v;
}

export function marketplaceSalePrice(msc: MscRow, markupPct: number | string | null | undefined): number {
  const vat = parseFloat(msc.vatRate ?? "") || 0;
  const base = marketplaceExVatPrice(msc) * (1 + vat / 100);
  const m = typeof markupPct === "string" ? parseFloat(markupPct) : (markupPct ?? 0);
  return Number((base * (1 + (isFinite(m) ? m : 0) / 100)).toFixed(2));
}

/** Yayına giden pazaryeri fiyatı: buybox otomatik fiyatı (0204, varsa) yoksa kart fiyatı × (1 + pazaryeri marjı). KDV dahil. */
export function mpPublicationSalePrice(msc: MscRow, pub: { mpMarkupPct: string | null; mpAutoPrice?: string | null }): number {
  const auto = parseFloat(pub.mpAutoPrice ?? "");
  return auto > 0 ? Number(auto.toFixed(2)) : marketplaceSalePrice(msc, pub.mpMarkupPct);
}

/** Siteye giden toplam stok = MSC/XML stoğu + yayına özel manuel stok. */
export const channelStock = (msc: MscRow, manualStock: number | null | undefined) => (msc.stock ?? 0) + (manualStock || 0);

/** Trendyol platform limiti: 20.000 ve üzeri stok reddedilir. */
export const MP_STOCK_HARD_CAP = 19999;
/** Pazaryerine giden stok = channelStock, kullanıcı maks. sınırı ve platform hard-cap'i (19999) ile kısıtlı. */
export const marketplaceQuantity = (msc: MscRow, manualStock: number | null | undefined, maxStock: number | null | undefined) => {
  const base = channelStock(msc, manualStock);
  const userCap = maxStock != null && maxStock > 0 ? maxStock : Infinity;
  return Math.max(0, Math.min(base, userCap, MP_STOCK_HARD_CAP));
};

/** Göreli görsel yolunu (/uploads/...) mutlaklaştırır; mutlaklaştırılamayan atlanır (Woo indiremez). */
export function toAbsoluteImage(u: string): string | null {
  if (/^https?:\/\//i.test(u)) return u;
  const base = (process.env.BASE_URL || process.env.PUBLIC_APP_URL || process.env.APP_URL || "").trim();
  if (u.startsWith("/") && /^https?:\/\//i.test(base)) return base.replace(/\/+$/, "") + u;
  return null;
}

/** Hızlı senkronla siteye OTOMATİK basılabilen içerik alanları. sefUrl (URL kırar), marka/kategori
 *  (site taksonomi ID-eşlemeli), sku (eşleştirme anahtarı) bilinçli olarak dışarıda. */
const CONTENT_PUSH_FIELDS = new Set(["name", "shortDescription", "longDescription", "metaTitle", "metaDescription", "metaKeywords", "weight", "images", "videos", "brand", "dimensions", "deliveryDays"]);

/** "Güncellenecek Alanlar" listesinde ayrı seçeneği olmayan alanın bağlı olduğu seçenek (anahtar kelime → meta başlık;
 *  teslim süresi → ilk yayında hep giden meta, seçimden bağımsız → null = her zaman). */
const gateKey = (f: string): string | null => (f === "metaKeywords" ? "metaTitle" : f === "deliveryDays" ? null : f);
const gateOk = (uf: string[] | null | undefined, f: string) => {
  // Videolar: "Görseller" ya da (yeni) "Videolar" seçeneğine bağlı — eski yayınların seçim listesinde "videos" yok.
  if (f === "videos") return !Array.isArray(uf) || uf.includes("videos") || uf.includes("images");
  const k = gateKey(f); return !Array.isArray(uf) || k === null || uf.includes(k);
};

/** Woo marka terimi id'si (ada göre bul, yoksa oluştur) — süreç içi önbellek (kanal+ad). */
const brandTermCache = new Map<string, number>();
export async function wooBrandTermId(c: ChannelCredentials, channelId: string, name: string): Promise<number | null> {
  const key = `${channelId}|${name.toLocaleLowerCase("tr")}`;
  const hit = brandTermCache.get(key);
  if (hit) return hit;
  try {
    const r = await wooRequest(c, `/products/brands?search=${encodeURIComponent(name)}&per_page=100`);
    if (r.status === 404) return null; // WC < 9.6: marka taksonomisi REST'te yok
    const arr = r.ok ? ((await r.json()) as { id?: number; name?: string }[]) : [];
    const found = arr.find((t) => String(t.name ?? "").trim().toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"));
    let id = found?.id ? Number(found.id) : null;
    if (!id) {
      const cr = await wooRequest(c, "/products/brands", { method: "POST", body: JSON.stringify({ name }) });
      const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
      id = cr.ok && j.id ? Number(j.id) : j.data?.resource_id ? Number(j.data.resource_id) : null;
    }
    if (id) brandTermCache.set(key, id);
    return id;
  } catch { return null; }
}

/** "Güncellenecek Alanlar" süzgeci: var olan üründe yalnız seçili alanlar; yeni üründe/`null`da hepsi. */
export function fieldGate(updateFields: string[] | null | undefined, isUpdate: boolean) {
  const gate = isUpdate && Array.isArray(updateFields);
  return (k: string) => !gate || (updateFields as string[]).includes(k);
}

export interface SyncResult { ok: boolean; updated: number; failed: number; checked: number; changed?: number; name?: string | null; error?: string }
/** Toplu senkron ilerleme kancası verisi (canlı panel için). */
export interface SyncProgress { done: number; total: number; updated: number; failed: number; changed: number; currentName: string | null }

// Velocity Storefront eklentisi KURULU OLMAYAN sitede /purge her zaman 404 döner — ama site yine de ~1.6 sn
// (yük altında 9+ sn) harcar → her güncellemede boşa yük. 404 gören kanalı bir süre ATLA (worker-yerel; süre
// dolunca yeniden dener — eklenti sonradan kurulabilir). Böylece her ürün başına gereksiz 2. istek gitmez.
const purgeSkipUntil = new Map<string, number>();
const PURGE_SKIP_MS = 6 * 60 * 60_000; // 6 saat
async function purgeChannelPost(c: ChannelCredentials, channelId: string, postId: number | null | undefined): Promise<void> {
  const until = purgeSkipUntil.get(channelId);
  if (until && Date.now() < until) return; // eklenti yok biliniyor → çağrı ATMA (boşuna 404+yavaşlık)
  try {
    const r = await vstRequest(c, "/purge", { method: "POST", body: JSON.stringify(postId ? { post_id: postId } : {}) });
    if (r.status === 404) purgeSkipUntil.set(channelId, Date.now() + PURGE_SKIP_MS); // eklenti/uç yok → bir süre atla
  } catch { /* eklenti yok/erişilemez */ }
}

export type MpSendResult = { ok: boolean; batchId?: string; error?: string };
type MpItem = { barcode: string; quantity?: number; salePrice?: number; listPrice?: number };
/** Pazaryeri fiyat/stok toplu gönderimi: kanal başına biriktirir, flush'ta tek istekte (≤500 ürün) gönderir.
 *  Toplu istek bütünüyle reddedilirse (tek bozuk ürün tüm isteği düşürebilir) ürünler tek tek yeniden denenir.
 *  Her ürünün kayıt işlemleri (CAS'li pending temizliği, batchId, log, izleme) kendi done() geri çağrısında yapılır. */
export class MpBatchCollector {
  private q = new Map<string, { c: ChannelCredentials; rows: { item: MpItem; done: (r: MpSendResult) => Promise<{ ok: boolean; changed: boolean }> }[] }>();
  add(channelId: string, c: ChannelCredentials, item: MpItem, done: (r: MpSendResult) => Promise<{ ok: boolean; changed: boolean }>): void {
    const e = this.q.get(channelId) ?? { c, rows: [] };
    e.rows.push({ item, done });
    this.q.set(channelId, e);
  }
  get size(): number { let n = 0; for (const e of this.q.values()) n += e.rows.length; return n; }
  async flush(): Promise<{ updated: number; failed: number; changed: number }> {
    let updated = 0, failed = 0, changed = 0;
    const tally = (x: { ok: boolean; changed: boolean }) => { if (x.ok) { updated++; if (x.changed) changed++; } else failed++; };
    const entries = [...this.q.values()];
    this.q.clear();
    for (const { c, rows } of entries) {
      const adapter = getMarketplaceAdapter(c.type);
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        let r: MpSendResult;
        try { r = await adapter.updatePriceStock(c, chunk.map((x) => x.item)); } catch (e) { r = { ok: false, error: (e as Error).message }; }
        if (r.ok || chunk.length === 1) { for (const x of chunk) tally(await x.done(r)); continue; }
        for (const x of chunk) {
          let one: MpSendResult;
          try { one = await adapter.updatePriceStock(c, [x.item]); } catch (e) { one = { ok: false, error: (e as Error).message }; }
          tally(await x.done(one));
        }
      }
    }
    return { updated, failed, changed };
  }
}

/** Bir MSC'nin yayında olduğu tüm sitelerde FİYAT + STOK'u yeniden hesaplayıp gönderir (hızlı canlı senkron).
 *  - Yalnız "fiyat"/"stok" seçili alanlar gönderilir (updateFields null = ikisi de).
 *  - Ürün sitede yoksa (404) yayından otomatik düşürülür (reconcile).
 *  İçerik (ad/açıklama/görsel) bu yolla GİTMEZ; onlar modaldan "Güncelle & Yayınla" ile gider. */
export async function syncPublishedPricesFor(tid: string, mscId: string, source: SyncLogSource = "feed-sync", channelId?: string, observation?: SyncObservation,
  /** Yalnız bu alanlar gönderilsin (ör. gridde stok düzenleme → yalnız stok; sitedeki fiyat ezilmez). Yayında bekleyen
   *  başka bir değişiklik (pending) varsa daraltma YAPILMAZ — aksi halde bekleyen fiyat işi gönderilmeden temizlenirdi. */
  onlyFields?: ("price" | "stock")[],
  /** Toplu gönderim (syncManyPublished): pazaryeri fiyat/stok isteği hemen atılmaz, kanala göre biriktirilip tek istekte gider. */
  mpCollector?: MpBatchCollector): Promise<SyncResult> {
  let msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, updated: 0, failed: 0, checked: 0, error: "Ürün yok." };
  const productName = msc.name ?? null; // ilerleme panelinde "şu an işlenen ürün"
  let changedCount = 0; // değeri gerçekten değişen (düzeltilen) yayın sayısı
  // Pazaryeri yayınlarında kimlik barkod (externalSku); site yayınlarında wooProductId.
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => (p.wooProductId || p.externalSku) && (!channelId || p.channelId === channelId));
  if (pubs.length === 0) return { ok: true, updated: 0, failed: 0, checked: 0, changed: 0, name: productName };
  const ownObservation = !observation;
  observation ??= await new SyncObservation(tid, source, pubs.filter(p => p.status !== "removed").map(p => ({ channelId: p.channelId, total: 1 }))).start();
  try {
  let updated = 0, failed = 0;
  // Manuel ("Yayındakileri Senkronla") HEPSİNİ zorlar; otomatik feed senkronu yalnız DEĞİŞENİ push eder.
  const force = source === "manual";
  for (const pubSnap of pubs) {
    const beforeUpdated = updated, beforeFailed = failed;
    let observationFailure = 0;
    let deferred = false; // pazaryeri isteği toplu gönderime bırakıldı → izleme kaydını toplayıcı yazar
    let detail: Partial<MonitorRunItem> = {};
    let previousPub = pubSnap;
    const beginSending = async (price: number | null, stock: number | null, body: Record<string, unknown> = {}) => {
      const values = describeSyncValues(previousPub, price, stock, body);
      detail = { ...detail, ...values, price, stock };
      await observation?.sending(pubSnap.channelId, [{ id: mscId, name: msc?.name ?? productName ?? "", sku: msc?.sku ?? null, price, stock, ...values }]);
    };
    const writeLog = (entries: Parameters<typeof insertSyncLogs>[1]) => {
      for (const entry of entries) {
        if (entry.action === "error") detail = { ...detail, state: "error", note: entry.note ?? "Gönderim başarısız." };
        else if ((entry.action === "price-stock" || entry.action === "publish") && detail.state !== "error") detail = { ...detail, state: "sent", note: entry.note ?? "Siteye gönderildi." };
      }
      return insertSyncLogs(tid, entries);
    };
    try {
    // Yarış koruması (M9): kart + yayın satırını yazımdan HEMEN ÖNCE TAZE oku (baştaki snapshot yerine).
    // Feed senkronu bu ürünü aramızda güncellediyse drain ESKİ fiyatı siteye geri yazmasın. PUT süresince
    // kalan dar pencere de aşağıdaki fresh pendingAt CAS'i ile sonraki drain turunda kendini düzeltir.
    const pub = await getPublication(tid, mscId, pubSnap.channelId);
    msc = await getMasterStockCard(tid, mscId);
    if (!msc) break; // kart bu arada silindi
    if (!pub) continue; // yayın bu arada kaldırıldı
    previousPub = pub;
    if (pub.status === "removed") continue; // XML'den kaldırılan ürünün stoğunu geri yazma
    // CAS damgası: bu yayının BU ANDAKİ pending işareti (taze okunur). Temizlik yalnız damga hâlâ aynıysa
    // yapılır — biz siteye yazarken feed senkronu YENİ bir işaret bastıysa o işaret silinmez, yeni fiyat
    // sonraki turda kesin gider (drain/feed yarışında değer kaybı olmaz).
    const pend = pub.pendingAt ?? null;
    // Kural değişikliği pending ile atomik kaydedilir. Kuralları bu snapshot'TAN SONRA oku:
    // aksi halde eski fiyatı yeni pending damgasıyla hesaplayıp yeni işi temizleyebiliriz.
    const rules = toPrRules(await listActivePricingRules(tid));
    // "Bu yayına hiç gönderim yapılamaz" durumlarında işaret temizlenir; bırakılsaydı ölü satırlar
    // bekleyen listesinde birikir, 400'lük drain turlarını doldurup taze işleri aç bırakırdı.
    const clearDead = () => clearPublicationPending(tid, pub.id, pend).catch(() => {});
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c) { failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {}); continue; } // kimlik çözülemedi (çoğu zaman kalıcı) → backoff seyrekleştirir
    if (!c.status) { await clearDead(); continue; } // Pasif kanala GÖNDERME; kanal yeniden açılışı zaten tam senkron ister
    // Sadece "fiyat"/"stok" seçili alanlar senkronda gönderilir (null = ikisi de).
    const excel = c.type === "woocommerce" ? applyExcelOffer(msc, await getExcelOfferForPublication(tid, mscId, pub.channelId), pub.manualStock ?? 0) : null;
    if (excel) msc = excel.msc;
    // İçerik sahibi (ürün ayarı > site ayarı; varsayılan pivoxml): izinli alanlar senkronla gider; PivoSEO kurulu
    // sitede sahiplik değiştiyse (pending 'contentOwner') ya da içerik giderse ürüne _pivoseo_skip işareti yazılır.
    const contentPolicy: ContentPolicy = c.type === "woocommerce" && pub.wooProductId ? await contentPolicyFor(tid, pub.channelId, msc.contentOwner) : { allowed: null, skipFlag: null };
    const ownerPending = (pub.pendingFields ?? []).includes("contentOwner");
    const uf = restrictForPivoseo(pub.updateFields, contentPolicy.allowed);
    const narrow = onlyFields?.length && !pub.pendingAt ? new Set(onlyFields) : null;
    const wantPrice = (!!excel?.managed || !Array.isArray(uf) || uf.includes("price")) && (!narrow || narrow.has("price"));
    const wantStock = (!!excel?.managed || !Array.isArray(uf) || uf.includes("stock")) && (!narrow || narrow.has("stock"));
    // Ek Nakliye Ücreti (SmartStore AdditionalShippingCharge) AYRI kapı: fiyattan bağımsız, YALNIZ açıkça
    // "Ek Kargo Ücreti" seçiliyse gider. null/varsayılan (yalnız fiyat+stok) → GİTMEZ; müşterinin SmartStore'daki
    // kendi ek nakliye değeri seçilmedikçe ezilmez. (SmartStore'a özel; Woo'da ek kargo fiyata gömülür.)
    const wantExtraShipping = Array.isArray(uf) && uf.includes("additionalShipping");
    // İçerik-yalnız yayın (kullanıcı Fiyat+Stok'u kapatıp yalnız name/images/description/meta seçti):
    // Woo içerik push'u ERKEN-ÇIKIŞLA düşmesin — aksi hâlde feed'in değiştirdiği ad/görsel siteye HİÇ
    // gitmez ve clearDead bekleyen içerik işaretini de siler. MP/SmartStore içerik göndermez → onlar için
    // eski davranış (yalnız fiyat/stok/ek-kargo yoksa çık); wooContentPending yalnız Woo'da true olur.
    const wooContentPending = c.type !== "smartstore" && !isMarketplace(c.type)
      && (pub.pendingFields ?? []).some((f) => CONTENT_PUSH_FIELDS.has(f) && gateOk(uf, f));
    if (!wantPrice && !wantStock && !wantExtraShipping && !wooContentPending && !(c.type === "woocommerce" && ((pub.pendingFields ?? []).includes("askPriceWhenOutOfStock") || (pub.pendingFields ?? []).includes("freeShipping") || (pub.pendingFields ?? []).includes("personalization") || (pub.pendingFields ?? []).includes("bulkOrder") || (ownerPending && contentPolicy.skipFlag !== null)))) { await clearDead(); continue; }
    if (isMarketplace(c.type)) {
      // Pazaryeri: KARTTAKİ HAM fiyat (fiyat kuralları/repricing UYGULANMAZ) — KDV DAHİL; yalnız published.
      if (pub.status !== "published" || !pub.externalSku) { await clearDead(); continue; }
      // Gönderim zamanlaması: otomatik senkron (feed/drain/reprice) zamanlanmış kanalda bekler — işaret (pending) KORUNUR,
      // worker'ın zamanlama turu pencereyi açınca gider. Elle işlemler (manual/publish/adopt) her zaman hemen gider.
      if ((source === "feed-sync" || source === "reprice") && mpShouldHold(await mpScheduleFor(tid, pub.channelId), pub.channelId)) continue;
      const sale = mpPublicationSalePrice(msc, pub); // buybox otomatik fiyatı ya da pazaryeri kâr marjı dahil kart fiyatı
      const item: { barcode: string; quantity?: number; salePrice?: number; listPrice?: number } = { barcode: pub.externalSku };
      if (wantPrice) { item.salePrice = sale; item.listPrice = sale; }
      if (wantStock) item.quantity = marketplaceQuantity(msc, pub.manualStock, pub.mpMaxStock);
      const changed = !alreadySynced(pub, item.salePrice ?? null, item.quantity ?? null);
      // Değer kanalda zaten doğru → istek atmadan işareti temizle (dedup pending'i kapatır).
      if (!force && !changed) { await clearDead(); continue; }
      await beginSending(item.salePrice ?? null, item.quantity ?? null);
      // Gönderim sonucu (tekil ya da toplu): true = kabul edildi.
      const onResult = async (r: MpSendResult): Promise<boolean> => {
        if (r.ok) {
          // r.ok = batch KABUL edildi (2xx + batchId); fiyat/stok UYGULAMASI asenkron olup sonra FAILED
          // olabilir (ürün pasif/arşiv, fiyat-bandı/buybox ihlali, format hatası). Optimistik olarak last_synced
          // yazıp pending temizliyoruz (drain aynı değeri tekrar POST edip batch SELİ üretmesin) AMA:
          //  • keepAttempts: syncAttempts'i SIFIRLAMA — reconcile-fail +1'leri birikip backoff büyüsün (kalıcı-
          //    hatalı üründe her ~15 dk'da bir sonsuz resend olmasın; done olunca markPublicationBatchDone 0'lar).
          //  • batchId + batchAt KAYDET → worker reconcile getBatchStatus(barkod) ile sonucu doğrular (yaz-doğrula'nın
          //    pazaryeri karşılığı): done→teyit, failed→sıfırla+yeniden-kuyruk, uzun-pending→yaş sınırıyla düş.
          await completePublicationSync(tid, pub.id, pend, item.salePrice ?? null, item.quantity ?? null, { keepAttempts: true }).catch(() => {});
          if (r.batchId) await setPublicationResult(tid, pub.id, { mpBatchId: r.batchId, mpBatchAt: new Date() }).catch(() => {});
          await writeLog([{ channelId: pub.channelId, mscId, sku: item.barcode, action: "price-stock", salePrice: item.salePrice ?? null, quantity: item.quantity ?? null, batchId: r.batchId ?? null, source: "feed-sync" }]).catch(() => {});
          return true;
        }
        await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {});
        await writeLog([{ channelId: pub.channelId, mscId, sku: pub.externalSku ?? "", action: "error", source, note: `Pazaryeri fiyat/stok gönderilemedi: ${(r.error ?? "bilinmeyen hata").slice(0, 220)}` }]).catch(() => {});
        return false;
      };
      if (mpCollector) {
        deferred = true;
        const chId = pubSnap.channelId, snapStatus = pubSnap.status;
        mpCollector.add(pub.channelId, c, item, async (r) => {
          const ok = await onResult(r).catch(() => false);
          if (snapStatus !== "removed") {
            observation?.record(chId, [{ id: mscId, name: msc?.name ?? productName ?? "", sku: msc?.sku ?? null, at: Date.now(), ...detail,
              state: ok ? (detail.state ?? "sent") : "error", note: ok ? (detail.note ?? "Pazaryerine gönderildi.") : (detail.note ?? "Gönderim tamamlanamadı; yeniden deneme bekleniyor.") }]);
            await observation?.settled(chId, 1, ok ? 1 : 0, ok ? 0 : 1);
          }
          return { ok, changed: ok && changed };
        });
        continue;
      }
      try {
        const r = await getMarketplaceAdapter(c.type).updatePriceStock(c, [item]);
        if (await onResult(r)) { updated++; if (changed) changedCount++; } else failed++;
      } catch (e) { failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {}); await writeLog([{ channelId: pub.channelId, mscId, sku: pub.externalSku ?? "", action: "error", source, note: (e as Error).message }]).catch(() => {}); }
      continue;
    }
    if (!pub.wooProductId && c.type !== "smartstore") { await clearDead(); continue; } // site yayını ama ürün bağlı değil
    if (c.type === "smartstore") {
      // Velocity'de yayından kaldırılmış (pub.status != published) yayına fiyat/stok GÖNDERME (senkron dışı).
      if (pub.status !== "published") { await clearDead(); continue; }
      // SmartStore: KDV dahil/hariç kanal ayarına göre fiyat. YALNIZ fiyat/stok (+ek nakliye) gönderilir;
      // YAYIN DURUMU (Published) dahil başka hiçbir alan dokunulmaz → müşterinin SmartStore verisi korunur.
      const priceExOrInc = channelExVatPrice(msc, rules, pub.channelId); // ek kargo fiyata dahil DEĞİL → AdditionalShippingCharge
      const vat = parseFloat(msc.vatRate ?? "") || 0;
      const price = c.pricesTaxInclusive ? priceExOrInc * (1 + vat / 100) : priceExOrInc;
      const id = pub.wooProductId ?? await smartFindProduct(c, smartMatchValue(c, msc, pub.externalSku));
      if (!id) { failed++; continue; }
      const body: Record<string, unknown> = {};
      const smartQty = channelStock(msc, pub.manualStock);
      const smartPrice = Number(price.toFixed(2));
      // Fiyat güncellemesiyle birlikte Ek Nakliye Ücreti de SmartStore'un kendi alanına yazılır (fiyata gömülmez).
      if (wantPrice) body.Price = smartPrice;
      // Ek Nakliye Ücreti fiyata gömülmez → yalnız "Ek Kargo Ücreti" seçiliyse SmartStore'un kendi alanına yazılır.
      if (wantExtraShipping) body.AdditionalShippingCharge = smartAdditionalShipping(msc, c.pricesTaxInclusive);
      if (wantStock) body.StockQuantity = smartQty;
      const changed = !alreadySynced(pub, wantPrice ? smartPrice : null, wantStock ? smartQty : null);
      if (!force && !changed) { await clearPublicationPending(tid, pub.id, pend).catch(() => {}); continue; } // değer zaten doğru → isteksiz temizle
      try {
        await beginSending(wantPrice ? smartPrice : null, wantStock ? smartQty : null, body);
        const r = await smartRequest(c, `/Products(${id})`, { method: "PATCH", body: JSON.stringify(body) });
        if (r.ok || r.status === 204) {
          updated++;
          await completePublicationSync(tid, pub.id, pend, wantPrice ? smartPrice : null, wantStock ? smartQty : null).catch(() => {});
          if (changed) changedCount++;
          await writeLog([{ channelId: pub.channelId, mscId, sku: pub.externalSku ?? String(id), action: "price-stock", salePrice: wantPrice ? smartPrice : null, quantity: wantStock ? smartQty : null, source }]).catch(() => {});
        } else if (r.status === 404 || /cannot find product entity/i.test(await r.text().catch(() => ""))) { detail = { ...detail, state: "removed", note: "Ürün sitede bulunamadığı için yayın bağlantısı kaldırıldı." }; await handleSiteNotFound(tid, pub, mscId, pub.externalSku ?? String(id), msc.name ?? "", "SmartStore"); await clearPublicationPending(tid, pub.id, pend).catch(() => {}); }
        else { failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {}); await writeLog([{ channelId: pub.channelId, mscId, sku: pub.externalSku ?? String(id), action: "error", source, note: `SmartStore PATCH ${r.status}` }]).catch(() => {}); }
      } catch (e) { failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {}); await writeLog([{ channelId: pub.channelId, mscId, sku: pub.externalSku ?? "", action: "error", source, note: (e as Error).message }]).catch(() => {}); }
      continue;
    }
    // WooCommerce: her site için kendi (+ tüm-site) fiyat kurallarını uygula. Ek Kargo Ücreti fiyata dahil.
    // Kanal "KDV dahil" ise gönderilen fiyata KDV eklenir (devralma geri-hesabıyla simetrik).
    const wooExVat = channelExVatPrice(msc, rules, pub.channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
    const wooVat = parseFloat(msc.vatRate ?? "") || 0;
    const regular = c.pricesTaxInclusive ? wooExVat * (1 + wooVat / 100) : wooExVat;
    const body: Record<string, unknown> = {};
    if (wantPrice) {
      body.regular_price = regular.toFixed(2);
      // İndirim yüzdesi [0,100) DIŞINDA ise sale_price 0/negatif olur: Woo ya ürünü bedavaya satar ya da
      // PUT'u 400'ler — 400 durumunda regular_price+stok AYNI gövdede olduğundan o ürünün fiyat VE stok
      // güncellemesi hiç uygulanmaz ve her retry aynı bozuk değerle 400 alır (kalıcı bloke). Geçersiz
      // yüzde (yanlış giriş: 100/150…) → indirim UYGULAMA (boş sale_price gönder).
      Object.assign(body, saleFields(pub, regular));
    }
    const wooQty = channelStock(msc, excel?.manualStock ?? pub.manualStock);
    // stock_status AÇIKÇA gönderilir (WC qty=0'da durumu her zaman çevirmez; tema stok sayısını gizlediğinden
    // site "Stokta/Stokta yok"u stock_status'tan okur). Feed senkronu 0 stoğu artık "Stokta yok" yapar.
    if (wantStock) { body.manage_stock = true; body.stock_quantity = wooQty; body.stock_status = wooQty > 0 ? "instock" : "outofstock"; }
    const wooPriceToSync = wantPrice ? Number(regular.toFixed(2)) : null;
    // orderIncrement bekliyorsa (toplu/geçici değişiklik — 1'e indirme dahil) fiyat/stok aynı olsa da gönder.
    const oiPending = (pub.pendingFields ?? []).includes("orderIncrement");
    // İçerik sahibi (PivoSEO) değişikliği bekliyorsa fiyat/stok aynı olsa da gönder (eskiden dedup onu atlayıp işareti
    // temizliyordu → _pivoseo_skip meta'sı hiç yazılmıyordu; toplu içerik sahibi değişikliğinde hep oluyordu).
    const changed = !!excel?.managed || oiPending || (ownerPending && contentPolicy.skipFlag !== null) || (pub.pendingFields ?? []).includes("askPriceWhenOutOfStock") || (pub.pendingFields ?? []).includes("freeShipping") || (pub.pendingFields ?? []).includes("personalization") || (pub.pendingFields ?? []).includes("bulkOrder") || !alreadySynced(pub, wooPriceToSync, wantStock ? wooQty : null);
    // Bekleyen İÇERİK alanları (Kilitli Alanlar sözleşmesi: kilitliyse MSC'ye yazılmadı → burada yok;
    // kilitsizse XML'i takip eder → siteye de gider). Yayının "Güncellenecek Alanlar" seçimi de sayılır.
    const contentFields = (pub.pendingFields ?? []).filter((f) => CONTENT_PUSH_FIELDS.has(f) && gateOk(uf, f));
    const contentPending = contentFields.length > 0;
    // Değer sitede zaten doğru VE içerik beklemiyor → istek atmadan işareti temizle (dedup).
    if (!force && !changed && !contentPending) { await clearPublicationPending(tid, pub.id, pend).catch(() => {}); continue; }
    let videoRes: SiteVideosResult | null = null, videoHash = "";
    if (contentPending) {
      if (contentFields.includes("name") && (msc.name ?? "").trim()) body.name = msc.name;
      if (contentFields.includes("shortDescription")) body.short_description = msc.shortDescription ?? "";
      if (contentFields.includes("longDescription")) body.description = msc.longDescription ?? "";
      if (contentFields.includes("weight")) { const w = parseFloat(msc.weight ?? ""); if (Number.isFinite(w) && w > 0) body.weight = String(w); /* boş/0 → GÖNDERME: sitedeki ağırlığı silmez (publishOne ile aynı) */ }
      // Marka: kart markası değişince (feed/elle) sitedeki marka da güncellenir. Geçersiz/boş marka gönderilmez
      // (sitedeki markayı silmek yerine korur); _vst_brand meta'sı her senkronda zaten gider.
      if (contentFields.includes("deliveryDays")) {
        // Tahmini teslim (kargoya verilme) = tedarikçi ortalaması + karta özel ek gün (publishOne ile aynı). 0 → temizle.
        const sup = msc.supplierId ? await getSupplier(tid, msc.supplierId).catch(() => null) : null;
        const total = (sup?.avgDeliveryDays ?? 0) + (msc.deliveryDays ?? 0);
        body.meta_data = [...(Array.isArray(body.meta_data) ? body.meta_data : []), { key: "_vt_delivery_days", value: total > 0 ? String(total) : "" }];
      }
      if (contentFields.includes("dimensions")) {
        // publishOne ile aynı eşleme: en=genişlik, boy=uzunluk, yükseklik=height; boş değer gönderilmez (sitedekini silmez).
        const d = (v?: string | null) => { const n = parseFloat(v ?? "") || 0; return n > 0 ? String(n) : undefined; };
        const dims = { length: d(msc.boy), width: d(msc.en), height: d(msc.yukseklik) };
        if (dims.length || dims.width || dims.height) body.dimensions = Object.fromEntries(Object.entries(dims).filter(([, v]) => v));
      }
      if (contentFields.includes("brand")) {
        // KARTIN markası önceliklidir (kaynak gerçek budur; yayındaki brandId ilk yayında karttan doldurulmuş eski değer
        // olabilir → onu tekrar göndermek değişikliği yutardı). Kart markası boş/geçersizse yayında seçilen marka.
        const b = makerBrand(msc.brand);
        const id = b ? await wooBrandTermId(c, pub.channelId, b) : pub.brandId ?? null;
        if (id) body.brands = [{ id }];
      }
      if (contentFields.includes("images")) {
        const abs = (msc.images ?? []).slice(0, 10).map(toAbsoluteImage).filter((u): u is string => !!u);
        // Yalnız çözülmüş görsel VARKEN galeriyi değiştir — boş liste WooCommerce'de galeriyi TAMAMEN
        // siler; MSC görselsizken/URL çözülemezken sitedeki görselleri yok ediyordu.
        if (abs.length > 0) {
          // Görselleri BİZ indirip WP medyaya yükle (tarayıcı başlıkları → tedarikçi hotlink 403'ünü aşar) →
          // Woo'ya media id ver; Woo yeniden indirmez. WP medya yüklenemezse URL'e düş (eski davranış).
          const mediaIds = await wooSideloadImages(c, abs);
          // Sideload BAŞARISIZSA ({src} ile) Woo'ya HAM URL VERME: biz tarayıcı başlıklarıyla bile indiremediysek
          // (gerçek 404/erişilemez) Woo hiç indiremez ve TÜM PUT'u "woocommerce_product_image_upload_error" 400
          // ile reddedip FİYAT/STOK güncellemesini de bloklar (bir bozuk görsel yüzünden ürün sitede hiç
          // güncellenmez — 952 üründe yaşandı). Sideload çalıştıysa media id gönder; çalışmadıysa görseli ATLA
          // (fiyat/stok yine gitsin; 404 görsel zaten güncellenemez, Woo'daki mevcut görsel korunur).
          if (mediaIds.length > 0) body.images = mediaIds.map((id) => ({ id }));
        }
      }
      if (contentFields.includes("videos")) {
        // Videolar (dosyalar sitede arka planda iner): hazır olanlar meta'ya; eksik kalırsa aşağıda yeniden sıraya alınır.
        const vids = normalizeMscVideos(msc.videos);
        videoRes = await resolveSiteVideos(c, vids);
        videoHash = videosHash(vids);
        body.meta_data = [...(Array.isArray(body.meta_data) ? body.meta_data : []), { key: VIDEO_META, value: videoRes.meta }];
      }
      if (contentFields.includes("metaTitle") || contentFields.includes("metaDescription") || contentFields.includes("metaKeywords")) {
        // SEO meta yalnız kanalda eklenti seçiliyse gidebilir (anahtar adları eklentiye göre).
        const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, pub.channelId))?.settings ?? {} });
        if (seoPlugin) {
          const md = wooSeoMeta(seoPlugin, {
            title: contentFields.includes("metaTitle") ? msc.metaTitle : null,
            description: contentFields.includes("metaDescription") ? msc.metaDescription : null,
            // Odak anahtar kelime (ilk anahtar kelime) — publishOne ile aynı; eskiden senkronda hiç gitmiyordu.
            focusKeyword: contentFields.includes("metaKeywords") ? msc.metaKeywords?.[0] ?? null : null,
          });
          if (md.length) body.meta_data = [...(Array.isArray(body.meta_data) ? body.meta_data : []), ...md]; // teslim süresi meta'sını ezme
        }
      }
    }
    // Adet Artış Miktarı (orderIncrement) → eklenti _vst_min_qty: sepette min N + adet N'in katlarıyla artar.
    // SEO meta varsa onunla birleşir; içerik beklemese de (yalnız fiyat/stok değişiminde) gönderilir.
    const minInc = msc.orderIncrement ?? 1;
    // 1 normalde gönderilmez (meta gereksiz); ama adet artışı değiştiyse (ör. 10 → 1) sitedeki eski değer kalmasın → "1" yazılır.
    if (minInc > 1 || excel?.managed || oiPending) {
      const md = Array.isArray(body.meta_data) ? (body.meta_data as { key: string; value: unknown }[]) : [];
      md.push({ key: "_vst_min_qty", value: minInc });
      body.meta_data = md;
    }
    body.meta_data = [...(Array.isArray(body.meta_data) ? body.meta_data : []), { key: "_vst_ask_price_when_out_of_stock", value: msc.askPriceWhenOutOfStock ? "yes" : "no" }, { key: "_vst_free_shipping", value: msc.freeShipping ? "yes" : "no" }, ...personalizationMetaFor(msc, pub.pendingFields), ...bulkOrderMetaFor(msc, pub.pendingFields), ...brandMeta(msc), ...excelOfferMeta(excel?.offer ?? null, wooQty),
      ...(contentPolicy.skipFlag !== null && (ownerPending || contentPending) ? [{ key: PIVOSEO_SKIP_META, value: contentPolicy.skipFlag }] : [])];
    if (excel?.managed) body.backorders = "no";
    try {
      if (excel?.managed && wooQty > 0) await requireExcelOfferSupport(c);
      if (msc.askPriceWhenOutOfStock || (pub.pendingFields ?? []).includes("askPriceWhenOutOfStock")) await requireAskPriceSupport(tid, pub.channelId, c);
      // Varyasyonlu ürünün rengi (0209): yalnız varyasyon alanları, varyasyon adresine (ad/görsel/kategori ana üründe).
      const sendBody = pub.wooParentId ? toVariationPatch(body) : body;
      await beginSending(wooPriceToSync, wantStock ? wooQty : null, sendBody);
      const r = await wooRequest(c, wooItemPath(pub), { method: "PUT", body: JSON.stringify(sendBody) });
      if (r.ok) {
        // YAZ-DOĞRULA: 2xx ≠ "uygulandı". Woo PUT yanıtı güncel ürünü (gerçek regular_price dahil)
        // döndürür; WAF/bakım/redirect sayfaları da 200 dönebilir (gövde ürün JSON'u olmaz) ve Woo
        // yük altında 200 deyip fiyatı işlemeyebilir. 2026-07-13/14 fırtınasında (83K istek/gün) tam
        // bu yaşandı: last_synced=61.31 yazıldı, sitede 62.30 kaldı; alreadySynced de "değişmedi"
        // deyip sapmayı SONSUZA DEK korudu. Bu yüzden yanıt gövdesi artık okunup doğrulanıyor.
        const j = (await r.json().catch(() => null)) as { id?: unknown; regular_price?: unknown; sale_price?: unknown; on_sale?: unknown; stock_quantity?: unknown; stock_status?: unknown; meta_data?: { key: string; value: unknown }[] } | null;
        if (!j || typeof j !== "object" || j.id == null) {
          // Sahte 200: gövde Woo ürünü değil → başarı SAYMA, last_synced YAZMA → sonraki senkron
          // yeniden dener (kendini onarır). Backoff sayesinde bozuk hedef 5dk→…→5sa aralıklarla denenir.
          failed++;
          await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {});
          await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "error", source, note: "Woo 2xx döndü ama yanıt ürün JSON'u değil (WAF/redirect/bakım sayfası?) — senkron sayılmadı, yeniden denenecek" }]).catch(() => {});
        } else {
          const applied = parseFloat(String(j.regular_price ?? ""));
          const priceMismatch = wooPriceToSync != null && Number.isFinite(applied) && Math.abs(applied - wooPriceToSync) >= 0.01;
          // STOK yaz-doğrula (fiyatla SİMETRİK): Woo 200 dönüp stoğu uygulamazsa (WAF/cache/yük — fiyat
          // için 3+ kez loglanmış aynı koşul) yalnız fiyat kontrol edilseydi mismatch=false çıkıp pending
          // temizlenir, alreadySynced stoğu bir daha GÖNDERMEZ → sapma kalıcı (aşırı satış / satış kaybı).
          // Woo PUT yanıtı stock_quantity'yi döndürür; salt-fiyat değişiminde stok body'de yoksa (wantStock
          // false) doğrulama atlanır.
          const appliedStock = Number(j.stock_quantity);
          const stockMismatch = wantStock && (excel?.managed
            ? j.stock_quantity == null || !Number.isFinite(appliedStock) || appliedStock < 0 || appliedStock > wooQty
            : Number.isFinite(appliedStock) && appliedStock !== wooQty);
          const expectedAskPrice = msc.askPriceWhenOutOfStock ? "yes" : "no";
          const metaMismatch = (msc.askPriceWhenOutOfStock || (pub.pendingFields ?? []).includes("askPriceWhenOutOfStock")) && (!Array.isArray(j.meta_data) || !j.meta_data.some(m => m.key === "_vst_ask_price_when_out_of_stock" && m.value === expectedAskPrice));
          const excelMetaMismatch = !!excel?.managed && wooQty > 0 && excelOfferMeta(excel.offer, wooQty).some(expected => !j.meta_data?.some(actual => actual.key === expected.key && String(actual.value) === String(expected.value)));
          const mismatch = priceMismatch || stockMismatch || metaMismatch || excelMetaMismatch || (!!excel?.managed && !Number.isFinite(applied));
          updated++;
          // Sapmada last_synced'e GÖNDERİLEN değil Woo'nun GERÇEKTEN kaydettiği fiyat yazılır
          // (alreadySynced "değişmedi" diyemez) ve işaret KALIR + backoff büyür (ensurePending:
          // priming'ten gelindiyse pending boş olabilirdi; o zaman tek denemede kuyruğun dışına
          // düşer, "uygulanana kadar dene" vaadi kırılırdı). Uygulamayan siteye istekler
          // 5dk→…→5sa aralıkla sürer — sonsuz spam yok, vazgeçme de yok.
          await completePublicationSync(tid, pub.id, pend, priceMismatch ? applied : wooPriceToSync, wantStock ? (stockMismatch || excel?.managed ? appliedStock : wooQty) : null, { keepPending: mismatch }).catch(() => {});
          if (videoRes) {
            // Tüm videolar sitede hazır → özet kaydedilir (değişmedikçe yeniden gönderilmez); indirme sürüyorsa yeniden sıraya.
            if (videoRes.complete) await setPublicationResult(tid, pub.id, { videosHash: videoHash }).catch(() => {});
            else if (videoRes.retry) await bumpPublicationSyncAttempt(tid, pub.id, { ensurePending: true, pendingField: "videos" }).catch(() => {});
            if (videoRes.warnings.length) await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "error", source, note: videoRes.warnings.join(" · ") }]).catch(() => {});
          }
          // XML feed aynası: fiyat/stok Woo yanıtından; içerik de gittiyse ürün siteden yeniden okunur.
          if (pub.wooProductId) {
            if (!pub.wooParentId) await notePriceStock(tid, pub.channelId, pub.wooProductId, j);
            if (contentPending) await noteProductsChanged(tid, pub.channelId, [pub.wooProductId]);
          }
          // Görsel gönderildiyse medya defteri HER durumda (fiyat SAPMASINDA bile) güncellenir: Woo her
          // PUT'ta harici görselleri yeniden indirip YENİ attachment üretir; defter güncellenmezse mismatch
          // yolunda her backoff denemesi galerinin tam bir kopyasını WP medyaya bırakır (L5). newMediaIds
          // boşsa (yanıtta görsel yok) orphan silme YAPILMAZ — yoksa tüm mevcut medya yanlışlıkla silinir.
          if (contentPending && contentFields.includes("images") && "images" in body) {
            const newMediaIds = (((j as { images?: { id?: number }[] }).images ?? [])).map((i) => Number(i.id)).filter(Boolean);
            if (newMediaIds.length) {
              const orphans = (pub.mediaIds ?? []).filter((mid) => !newMediaIds.includes(mid));
              for (const mid of orphans) { try { await wpV2Request(c, `/media/${mid}?force=true`, { method: "DELETE" }); } catch { /* atla */ } }
              await setPublicationResult(tid, pub.id, { mediaIds: newMediaIds }).catch(() => {});
            }
          }
          if (mismatch) {
            if (!metaMismatch) observationFailure++;
            await bumpPublicationSyncAttempt(tid, pub.id, { ensurePending: true, ...(metaMismatch ? { pendingField: "askPriceWhenOutOfStock" } : {}) }).catch(() => {});
            const notes: string[] = [];
            if (priceMismatch) notes.push(`fiyat gönderilen ${wooPriceToSync}, sitede kalan ${applied}`);
            if (stockMismatch) notes.push(`stok gönderilen ${wooQty}, sitede kalan ${appliedStock}`);
            if (metaMismatch) { notes.push("Fiyat Sorunuz ayarı doğrulanamadı"); failed++; updated--; }
            await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "error", source, note: `Woo uygulamadı (${notes.join("; ")}) — aralıklı yeniden denenecek` }]).catch(() => {});
          } else {
            if (changed) changedCount++;
          await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "price-stock", salePrice: wooPriceToSync, quantity: wantStock ? wooQty : null, source }]).catch(() => {});
            if (contentPending) {
              await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "publish", source, note: `İçerik senkronu: ${contentFields.join(", ")}` }]).catch(() => {});
            }
            // Adet paketi: birim fiyat değiştiyse (ya da elle zorlanan senkronda) paket fiyatlarını da yeniden çöz + gönder.
            const bundle = wantPrice && (changed || force) ? await getMscBundle(tid, mscId).catch(() => null) : null;
            if (bundle && pub.wooProductId && !pub.wooParentId) {
              // Paket fiyatları NORMAL birim fiyattan (paket yalnız fiyat değişince yeniden gönderilir; indirimden
              // çözülürse indirim bitince paket indirimli kalırdı). İndirim dönemindeki "eski fiyat" eklentide canlı
              // birim fiyatla sınırlanır (class-vst-bundle).
              const bundleRes = await pushBundlePrices(c, pub.wooProductId, bundle, channelUnitIncPrice(msc, rules, pub.channelId, c.pricesTaxInclusive), msc.orderIncrement ?? 1);
              if (bundleRes === "failed")
                await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "error", source, note: "Fiyat gönderildi ama adet paketi fiyatları güncellenemedi" }]).catch(() => {});
            }
            // Gerçekten değişti → sitenin tam-sayfa cache'ini temizle (WC REST güncellemesi cache eklentisini
            // tetiklemiyor → tekil fiyat/stok sayfada bayat kalıyordu). Eklenti yoksa 404 → sessiz atla.
            if (changed || contentPending) {
              await purgeChannelPost(c, pub.channelId, pub.wooParentId ?? pub.wooProductId); // eklenti yoksa 404'te atlar (boşuna yük yok)
            }
          }
        }
      } else {
        // Hata gövdesindeki KODA bak (status'a DEĞİL): ürün sitede silinmişse WooCommerce sürüme göre 404 VEYA
        // 400 döndürüyor (faksfotokopi 400 + woocommerce_rest_product_invalid_id) — status'a bakan eski kod bunu
        // kaçırıp sonsuza dek yeniden deniyordu (14-17 deneme). Batch yolu (processWooBatchResults) zaten koda
        // bakıyor; tekli PUT da aynı davranmalı.
        const eb = await r.text().catch(() => "");
        const productMissing = /woocommerce_rest_product(_variation)?_invalid_id|rest_post_invalid_id/.test(eb);
        if (productMissing) {
          // (a) ÜRÜN sitede silinmiş → yayından düşür (draft + wooProductId null) → sonsuz "Geçersiz kimlik" biter.
          detail = { ...detail, state: "removed", note: "Ürün sitede bulunamadığı için yayın bağlantısı kaldırıldı." }; await handleSiteNotFound(tid, pub, mscId, msc.sku ?? String(pub.wooProductId), msc.name ?? "", "WooCommerce");
          await clearPublicationPending(tid, pub.id, pend).catch(() => {});
        } else if (r.status === 404) {
          // (b) SİTE-GENELİ 404 (rest_no_route: WooCommerce eklentisi devre-dışı / REST route bozuk) → GEÇİCİ.
          // Koşulsuz draft'lamak, eklenti kapalıyken TÜM katalogu düşürürdü → wooProductId'yi KORU, backoff'la beklet.
          failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {});
          await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "error", source, note: `Woo 404 (site-geneli? WooCommerce REST route yok) — yayın korundu, yeniden denenecek: ${eb.replace(/\s+/g, " ").slice(0, 160)}` }]).catch(() => {});
        } else {
          failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {});
          await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? String(pub.wooProductId), action: "error", source, note: `Woo PUT ${r.status}: ${eb.replace(/\s+/g, " ").slice(0, 220)}` }]).catch(() => {});
        }
      }
    } catch (e) { failed++; await bumpPublicationSyncAttempt(tid, pub.id).catch(() => {}); await writeLog([{ channelId: pub.channelId, mscId, sku: msc.sku ?? "", action: "error", source, note: (e as Error).message }]).catch(() => {}); }
    } catch (error) {
      observationFailure++;
      detail = { ...detail, state: "error", note: (error as Error).message };
      throw error;
    } finally {
      if (!deferred && pubSnap.status !== "removed") observation?.record(pubSnap.channelId, [{
        id: mscId, name: msc?.name ?? productName ?? "", sku: msc?.sku ?? null, at: Date.now(),
        ...detail, state: failed - beforeFailed + observationFailure > 0 ? "error" : detail.state ?? (updated > beforeUpdated ? "sent" : "skipped"),
        note: detail.note ?? (failed - beforeFailed + observationFailure > 0 ? "Gönderim tamamlanamadı; yeniden deneme bekleniyor." : updated > beforeUpdated ? "Siteye gönderildi." : "Mevcut değerler veya yayın ayarları nedeniyle gönderim yapılmadı."),
      }]);
      if (!deferred && pubSnap.status !== "removed") await observation?.settled(pubSnap.channelId, 1, updated - beforeUpdated, failed - beforeFailed + observationFailure);
    }
  }
  return { ok: true, updated, failed, checked: pubs.length, changed: changedCount, name: productName };
  } finally { if (ownObservation) await observation.finish(); }
}

/** Ürün XML'den kaldırıldı: sitelerde SİLMEDEN stoğu 0'a çeker ve yayını "removed" işaretler.
 *  Ürün sitede yoksa (404) yayından düşürür. Etkilenen site sayısını döndürür. */
export async function markRemovedOnSites(tid: string, mscId: string, observation?: SyncObservation): Promise<{ count: number }> {
  const pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => (p.wooProductId || p.externalSku) && p.status !== "removed");
  const card = observation ? await getMasterStockCard(tid, mscId).catch(() => null) : null;
  let count = 0;
  for (const pub of pubs) {
    const before = count;
    const observationValues = describeSyncValues(pub, null, 0);
    try {
    const c = await getChannelCredentials(tid, pub.channelId);
    if (!c) continue;
    // XML kaynağından kaybolma, bağımsız Excel teklifinin stoğunu ve yayınını kapatmaz.
    const offer = c.type === "woocommerce" ? await getExcelOfferForPublication(tid, mscId, pub.channelId) : null;
    if (offer && offer.state !== "exhausted" && offer.state !== "ended" && offer.remainingQuota > 0) {
      await syncPublishedPricesFor(tid, mscId, "feed-sync", pub.channelId);
      continue;
    }
    await observation?.sending(pub.channelId, [{ id: mscId, name: card?.name ?? "", sku: card?.sku ?? null, stock: 0, ...observationValues }]);
    try {
      if (isMarketplace(c.type)) {
        // Pazaryeri: stoğu 0'a çek (ürünü silme). YALNIZ çağrı başarılıysa "removed" işaretle — aksi hâlde
        // yayın 'removed' olunca listPublishedMscsRemovedFromFeed onu bir daha SEÇMEZ, sıfırlama asla
        // yeniden denenmez (pazaryerinde bayat stokla satış sürer/oversell). Başarısızsa non-removed bırak →
        // sonraki feed turu (fp.removedAt hâlâ dolu) tekrar dener.
        if (!pub.externalSku) continue;
        const res = await getMarketplaceAdapter(c.type).updatePriceStock(c, [{ barcode: pub.externalSku, quantity: 0 }]);
        if (!res.ok) continue;
        await insertSyncLogs(tid, [{ channelId: pub.channelId, mscId, sku: pub.externalSku, action: "stock-zero", quantity: 0, source: "feed-sync", note: "Ürün XML'den kaldırıldı" }]).catch(() => {});
        await setPublicationResult(tid, pub.id, { status: "removed" });
        count++;
        continue;
      }
      if (!pub.wooProductId) continue;
      if (c.type === "smartstore") {
        const id = pub.wooProductId!;
        const r = await smartRequest(c, `/Products(${id})`, { method: "PATCH", body: JSON.stringify({ StockQuantity: 0, Published: true }) });
        if (r.status === 404) { await setPublicationResult(tid, pub.id, { wooProductId: null, mediaIds: [], status: "draft", lastPublishedAt: null }); continue; }
        if (!(r.ok || r.status === 204)) continue; // sıfırlama UYGULANMADI (5xx/WAF) → 'removed' YAPMA, sonraki turda yeniden dene
      } else {
        const r = await wooRequest(c, wooItemPath(pub), { method: "PUT", body: JSON.stringify({ manage_stock: true, stock_quantity: 0, stock_status: "outofstock", ...(offer ? { backorders: "no", meta_data: excelOfferMeta(offer, 0) } : {}) }) });
        if (r.status === 404) { await setPublicationResult(tid, pub.id, { wooProductId: null, wooParentId: null, mediaIds: [], status: "draft", lastPublishedAt: null }); continue; }
        if (!r.ok) continue; // stok 0 uygulanmadı (5xx/WAF sahte-yanıt) → 'removed' YAPMA, sonraki feed turunda yeniden dene
      }
      // Ürünü SİLMEDEN yalnız yayın durumunu "removed" yap (wooProductId korunur).
      await setPublicationResult(tid, pub.id, { status: "removed" });
      count++;
      await insertSyncLogs(tid, [{ channelId: pub.channelId, mscId, sku: card?.sku ?? String(pub.wooProductId), action: "stock-zero", quantity: 0, source: "feed-sync", note: "XML’den kaldırılan ürün için stok sıfırlama isteği site tarafından kabul edildi." }]).catch(() => {});
    } catch { /* atla — bir sonraki feed çalışmasında tekrar denenir */ }
    } finally {
      observation?.record(pub.channelId, [{ id: mscId, name: card?.name ?? "", sku: card?.sku ?? null, at: Date.now(), state: count > before ? "sent" : "error", stock: 0, ...observationValues, note: count > before ? "Stok sıfırlama isteği kabul edildi." : "Stok sıfırlama tamamlanamadı; ürün sitede bulunamamış veya site isteği başarısız olmuş olabilir." }]);
      await observation?.settled(pub.channelId, 1, count - before, count === before ? 1 : 0);
    }
  }
  return { count };
}

/* ————————————————————— TOPLU (batch) fiyat/stok senkronu —————————————————————
 * Sorun: fiyat/stok her ürün için AYRI PUT /products/<id> gidiyordu → çok ürün değişince site (Woo) boğuluyordu
 * (83K istek/gün fırtınası). Çözüm: WooCommerce POST /products/batch (tek istekte ≤100 ürün). YALNIZ Woo
 * "fiyat/stok-yalnız" güncellemeleri batch'lenir; içerik/görsel + SmartStore + pazaryeri eski per-ürün yola
 * (syncPublishedPricesFor) düşer — o yol DOKUNULMADAN korunur (regresyon riski yok). Tüm invariant'lar öğe-öğe
 * korunur: yaz-doğrula (fiyat/stok sapması), CAS pendingAt temizleme, backoff, değişim-logu. Batch yanıtı ürün
 * id'siyle döner → id ile eşleştirilir. Batch içinde cache-purge YAPILMAZ (yük + cache-miss dalgası azalsın;
 * eklentili sitede ürün sayfaları zaten no-cache → fiyat taze). */

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface WooBatchItem {
  observationValues: ReturnType<typeof describeSyncValues>;
  mscId: string; channelId: string; pubId: string; wooProductId: number;
  body: Record<string, unknown>;     // /products/batch "update" öğesi (id dahil)
  pend: Date | null;                 // CAS damgası (temizleme yalnız damga hâlâ aynıysa)
  wooPriceToSync: number | null; wooQty: number; wantStock: boolean;
  changed: boolean; sku: string | null; name: string | null;
}
type PubClass =
  | { kind: "batch"; item: WooBatchItem }
  | { kind: "skip"; note?: string; clearPend?: { pubId: string; pend: Date | null } }
  | { kind: "fallback" };

/** Bir Woo yayınını sınıfla: batch'lenebilir fiyat/stok mı, atla mı (dedup/pasif), yoksa per-ürün yola mı düşsün.
 *  Fiyat/stok gövde mantığı syncPublishedPricesFor'un Woo dalıyla BİREBİR aynı tutulmalıdır. */
function classifyWooPub(msc: MscRow, pub: PublicationRow, c: ChannelCredentials | null, rules: ReturnType<typeof toPrRules>, force: boolean, hasBundle = false, supplierAvgDays = 0): PubClass {
  if (!c || c.type !== "woocommerce" || !pub.wooProductId || pub.wooParentId) return { kind: "fallback" }; // varyasyon (0209) → tekli yol (varyasyon adresi) // Woo değil / kimlik yok / ürün bağsız → eski yol
  if (!c.status) return { kind: "skip", note: "Site pasif olduğu için gönderilmedi.", clearPend: { pubId: pub.id, pend: pub.pendingAt ?? null } }; // pasif kanal → gönderme + işareti temizle
  if (pub.status === "removed") return { kind: "skip" }; // kaldırılan ürün → dokunma
  const uf = pub.updateFields;
  const wantPrice = !Array.isArray(uf) || uf.includes("price");
  const wantStock = !Array.isArray(uf) || uf.includes("stock");
  const pendingContent = (pub.pendingFields ?? []).filter((f) => CONTENT_PUSH_FIELDS.has(f) && gateOk(uf, f));
  // Yalnız ağırlık bekliyorsa batch gövdesine eklenir (medya yok → per-ürün yola düşmeye gerek yok; binlerce üründe hızlı).
  // Ağırlık / teslim süresi (meta) bekliyorsa batch gövdesine eklenir (medya yok → per-ürün yola gerek yok; tedarikçi
  // teslim süresi değişince binlerce ürünü tek tek PUT etmesin).
  const weightOnly = pendingContent.length > 0 && pendingContent.every((f) => f === "weight" || f === "deliveryDays");
  const contentPending = pendingContent.length > 0 && !weightOnly;
  const oiPending = (pub.pendingFields ?? []).includes("orderIncrement");
  if (contentPending || msc.askPriceWhenOutOfStock || (pub.pendingFields ?? []).includes("askPriceWhenOutOfStock") || (pub.pendingFields ?? []).includes("freeShipping") || (pub.pendingFields ?? []).includes("personalization") || (pub.pendingFields ?? []).includes("bulkOrder") || (pub.pendingFields ?? []).includes("contentOwner")) return { kind: "fallback" }; // içerik/görsel → per-ürün (medya yükleme gerekir)
  const pend = pub.pendingAt ?? null;
  if (!wantPrice && !wantStock) return { kind: "skip", note: "Fiyat ve stok gönderimi kapalı.", clearPend: { pubId: pub.id, pend } };
  const wooExVat = channelExVatPrice(msc, rules, pub.channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
  const wooVat = parseFloat(msc.vatRate ?? "") || 0;
  const regular = c.pricesTaxInclusive ? wooExVat * (1 + wooVat / 100) : wooExVat;
  const body: Record<string, unknown> = { id: pub.wooProductId };
  if (wantPrice) {
    body.regular_price = regular.toFixed(2);
    Object.assign(body, saleFields(pub, regular));
  }
  const wooQty = channelStock(msc, pub.manualStock);
  if (wantStock) { body.manage_stock = true; body.stock_quantity = wooQty; body.stock_status = wooQty > 0 ? "instock" : "outofstock"; }
  const minInc = msc.orderIncrement ?? 1;
  body.meta_data = [{ key: "_vst_ask_price_when_out_of_stock", value: msc.askPriceWhenOutOfStock ? "yes" : "no" }, { key: "_vst_free_shipping", value: msc.freeShipping ? "yes" : "no" }, ...personalizationMetaFor(msc, pub.pendingFields), ...bulkOrderMetaFor(msc, pub.pendingFields), ...brandMeta(msc), ...(minInc > 1 || oiPending ? [{ key: "_vst_min_qty", value: minInc }] : [])];
  if (weightOnly && pendingContent.includes("weight")) { const w = parseFloat(msc.weight ?? ""); if (Number.isFinite(w) && w > 0) body.weight = String(w); /* boş/0 → GÖNDERME: sitedeki ağırlığı silmez (publishOne ile aynı) */ }
  if (weightOnly && pendingContent.includes("deliveryDays")) {
    const total = supplierAvgDays + (msc.deliveryDays ?? 0);
    (body.meta_data as { key: string; value: unknown }[]).push({ key: "_vt_delivery_days", value: total > 0 ? String(total) : "" });
  }
  const wooPriceToSync = wantPrice ? Number(regular.toFixed(2)) : null;
  const changed = oiPending || weightOnly || (pub.pendingFields ?? []).includes("askPriceWhenOutOfStock") || !alreadySynced(pub, wooPriceToSync, wantStock ? wooQty : null);
  if (!force && !changed) return { kind: "skip", note: "Fiyat ve stok önceki gönderimle aynı; yeniden gönderilmedi.", clearPend: { pubId: pub.id, pend } }; // değer zaten doğru → istek atma (dedup)
  // Adet paketli üründe fiyat değişince paket fiyatları da gönderilmeli → per-ürün yola düş (batch paketi göndermez).
  if (wantPrice && hasBundle) return { kind: "fallback" };
  return { kind: "batch", item: { mscId: msc.id, channelId: pub.channelId, pubId: pub.id, wooProductId: pub.wooProductId, body, pend, wooPriceToSync, wooQty, wantStock, changed, observationValues: describeSyncValues(pub, wooPriceToSync, wantStock ? wooQty : null, body), sku: msc.sku ?? null, name: msc.name ?? null } };
}

/** Batch yanıtını (update[]) öğe-öğe işle: yaz-doğrula + last_synced + CAS pending temizleme + backoff + log.
 *  Per-ürün PUT'un başarı dalıyla (mismatch/404/hata) aynı davranır — yanıt ürün id'siyle eşleştirilir. */
async function processWooBatchResults(tid: string, items: WooBatchItem[], respUpdate: unknown[], source: SyncLogSource, observation?: SyncObservation): Promise<{ updated: number; failed: number; changed: number; unapplied: number }> {
  let updated = 0, failed = 0, changed = 0, unapplied = 0;
  const byId = new Map<number, { id?: unknown; regular_price?: unknown; sale_price?: unknown; on_sale?: unknown; stock_quantity?: unknown; stock_status?: unknown; error?: { code?: string; message?: string } }>();
  for (const r of (Array.isArray(respUpdate) ? respUpdate : [])) { const o = r as { id?: unknown }; if (o && o.id != null) byId.set(Number(o.id), r as never); }
  for (const it of items) {
    const detail: MonitorRunItem = { id: it.mscId, name: it.name ?? "", sku: it.sku, at: Date.now(), state: "unknown", ...it.observationValues, price: it.wooPriceToSync, stock: it.wantStock ? it.wooQty : null };
    const writeLog = (entries: Parameters<typeof insertSyncLogs>[1]) => {
      for (const entry of entries) {
        if (entry.action === "error") { detail.state = "error"; detail.note = entry.note ?? "Gönderim başarısız."; }
        else if (entry.action === "price-stock") { detail.state = "sent"; detail.note = "Siteye gönderildi."; }
      }
      return insertSyncLogs(tid, entries);
    };
    try {
    const j = byId.get(it.wooProductId);
    if (!j) { failed++; await bumpPublicationSyncAttempt(tid, it.pubId).catch(() => {}); await writeLog([{ channelId: it.channelId, mscId: it.mscId, sku: it.sku ?? String(it.wooProductId), action: "error", source, note: "Batch yanıtında ürün yok — yeniden denenecek" }]).catch(() => {}); continue; }
    if (j.error) {
      const code = String(j.error.code ?? "");
      if (/woocommerce_rest_product(_variation)?_invalid_id|rest_post_invalid_id/.test(code)) { detail.state = "removed"; detail.note = "Ürün sitede bulunamadığı için yayın bağlantısı kaldırıldı."; await handleSiteNotFound(tid, { id: it.pubId, channelId: it.channelId }, it.mscId, it.sku ?? String(it.wooProductId), it.name ?? "", "WooCommerce"); await clearPublicationPending(tid, it.pubId, it.pend).catch(() => {}); }
      else { failed++; await bumpPublicationSyncAttempt(tid, it.pubId).catch(() => {}); await writeLog([{ channelId: it.channelId, mscId: it.mscId, sku: it.sku ?? String(it.wooProductId), action: "error", source, note: `Batch öğe hatası: ${String(j.error.message ?? code).slice(0, 180)}` }]).catch(() => {}); }
      continue;
    }
    const applied = parseFloat(String(j.regular_price ?? ""));
    const priceMismatch = it.wooPriceToSync != null && Number.isFinite(applied) && Math.abs(applied - it.wooPriceToSync) >= 0.01;
    const appliedStock = Number(j.stock_quantity);
    const stockMismatch = it.wantStock && Number.isFinite(appliedStock) && appliedStock !== it.wooQty;
    updated++;
    // Sapmada Woo'nun GERÇEKTEN kaydettiği değer yazılır (alreadySynced "değişmedi" diyemez) + pending kalır + backoff.
    await completePublicationSync(tid, it.pubId, it.pend, priceMismatch ? applied : it.wooPriceToSync, it.wantStock ? (stockMismatch ? appliedStock : it.wooQty) : null, { keepPending: priceMismatch || stockMismatch }).catch(() => {});
    await notePriceStock(tid, it.channelId, it.wooProductId, j); // XML feed aynası: Woo'nun GERÇEKTEN uyguladığı değerler
    if (priceMismatch || stockMismatch) {
      unapplied++;
      await bumpPublicationSyncAttempt(tid, it.pubId, { ensurePending: true }).catch(() => {});
      const notes: string[] = [];
      if (priceMismatch) notes.push(`fiyat gönderilen ${it.wooPriceToSync}, sitede ${applied}`);
      if (stockMismatch) notes.push(`stok gönderilen ${it.wooQty}, sitede ${appliedStock}`);
      await writeLog([{ channelId: it.channelId, mscId: it.mscId, sku: it.sku ?? String(it.wooProductId), action: "error", source, note: `Woo uygulamadı (${notes.join("; ")}) — yeniden denenecek` }]).catch(() => {});
    } else {
      if (it.changed) changed++;
      await writeLog([{ channelId: it.channelId, mscId: it.mscId, sku: it.sku ?? String(it.wooProductId), action: "price-stock", salePrice: it.wooPriceToSync, quantity: it.wantStock ? it.wooQty : null, source }]).catch(() => {});
    }
    } finally { observation?.record(it.channelId, [{ ...detail, at: Date.now() }]); }
  }
  return { updated, failed, changed, unapplied };
}

const WOO_BATCH_WINDOW = 300; // staleness penceresini sınırla: bu kadar MSC topla → batch'le → sonraki pencere

/** Bir tenant'ın verilen MSC id'lerinin tümünü senkronlar (toplu). Woo fiyat/stok-yalnız güncellemeler
 *  POST /products/batch ile toplanır (site başına ayarlanabilir boyut/hız); geri kalan (içerik/SmartStore/
 *  pazaryeri) per-ürün yola düşer. Hata yalıtımı: tek bozuk kayıt partiyi düşürmez. */
export async function syncManyPublished(
  tid: string, mscIds: string[], source: SyncLogSource = "feed-sync",
  onProgress?: (p: SyncProgress) => void | Promise<void>,
  channelId?: string, monitorSource?: string,
): Promise<{ products: number; updated: number; failed: number; changed: number }> {
  const targets = await getSyncMonitorTargets(tid, mscIds, channelId).catch(() => []);
  const observation = await new SyncObservation(tid, monitorSource ?? source, targets).start();
  try {
  let updated = 0, failed = 0, changed = 0, done = 0;
  const total = mscIds.length;
  const force = source === "manual";
  const startTs = Date.now();
  const THROTTLE_DEADLINE_MS = 10 * 60_000; // maxPerMin ile throttle EDİLİYORSA çağrı bunu aşınca durur (kalan pending → sonraki tur); sınırsız (maxPerMin=0) modda deadline YOK → manuel/besleme tam koşar
  let anyThrottle = false, stop = false;
  const credCache = new Map<string, ChannelCredentials | null>();
  const getCred = async (ch: string) => { if (!credCache.has(ch)) credCache.set(ch, await getChannelCredentials(tid, ch).catch(() => null)); return credCache.get(ch) ?? null; };
  const cfgCache = new Map<string, { batchSize: number; maxPerMin: number }>();
  const getCfg = async (ch: string) => {
    if (!cfgCache.has(ch)) { const s = (await getChannel(tid, ch).catch(() => null))?.settings?.sync; cfgCache.set(ch, { batchSize: Math.min(100, Math.max(1, Number(s?.batchSize) || 100)), maxPerMin: Math.max(0, Number(s?.maxPerMin) || 0) }); }
    return cfgCache.get(ch)!;
  };

  // Tedarikçi ortalama teslim süresi (batch'te _vt_delivery_days meta'sı için) — çağrı içi önbellek.
  const supAvgCache = new Map<string, number>();
  const supplierAvgDays = async (sid: string): Promise<number> => {
    if (!supAvgCache.has(sid)) supAvgCache.set(sid, (await getSupplier(tid, sid).catch(() => null))?.avgDeliveryDays ?? 0);
    return supAvgCache.get(sid)!;
  };
  for (let w = 0; w < mscIds.length; w += WOO_BATCH_WINDOW) {
    const windowIds = mscIds.slice(w, w + WOO_BATCH_WINDOW);
    const batchByChannel = new Map<string, WooBatchItem[]>();
    const fallback: string[] = [];
    let lastName: string | null = null;
    // Önce pencerenin yayın snapshot'larını, sonra fiyat kurallarını oku. Yeni kural + pending
    // arada kaydedilirse yeni fiyat hesaplanır; daha sonra kaydedilirse eski damgalı CAS işi korur.
    const snapshots: { msc: MscRow; pubs: PublicationRow[] }[] = [];
    // 1) Pencereyi sınıfla: tüm pub'ları batch/skip olan MSC → batch; herhangi biri fallback → tüm MSC per-ürün yola.
    for (const mscId of windowIds) {
      let pubs: PublicationRow[] = [];
      try { pubs = (await listPublicationsForMsc(tid, mscId)).filter((p) => (p.wooProductId || p.externalSku) && (!channelId || p.channelId === channelId)); } catch { /* atla */ }
      if (!pubs.length) { done++; continue; }
      // Damgayı stoktan önce oku: sipariş ikisini atomik değiştirirken eski stok yeni damgayla eşleşmesin.
      let msc: MscRow | null = null;
      try { msc = await getMasterStockCard(tid, mscId); } catch { /* atla */ }
      if (!msc) { done++; continue; }
      lastName = msc.name ?? null;
      snapshots.push({ msc, pubs });
    }
    const rules = toPrRules(await listActivePricingRules(tid));
    const bundled = await listMscIdsWithActiveBundle(tid, snapshots.map((x) => x.msc.id)).catch(() => new Set<string>());
    for (const { msc, pubs } of snapshots) {
      const mscId = msc.id;
      lastName = msc.name ?? null;
      let allHandled = true;
      const built: WooBatchItem[] = [];
      const skips: { pubId: string; pend: Date | null }[] = [];
      const skippedChannels: { channel: string; note?: string }[] = [];
      for (const pub of pubs) {
        const credentials = await getCred(pub.channelId);
        // Excel teklifleri capability, revision ve checkout metası için tekil güvenli yoldan geçer.
        const offer = credentials?.type === "woocommerce" ? await getExcelOfferForPublication(tid, mscId, pub.channelId) : null;
        // PivoSEO kısıtlı site → batch yalnız yayının kendi alanlarına bakar, site kısıtını bilmez (Site > Ayarlar'da
        // kapatılan fiyat/stok/ağırlık yine yazılırdı) → per-ürün yola (restrictForPivoseo uygular).
        const pivoseo = credentials?.type === "woocommerce" ? await contentPolicyFor(tid, pub.channelId, msc.contentOwner).catch(() => null) : null;
        const supAvg = msc.supplierId && (pub.pendingFields ?? []).includes("deliveryDays") ? await supplierAvgDays(msc.supplierId) : 0;
        const cls = offer || pivoseo?.allowed ? { kind: "fallback" as const } : classifyWooPub(msc, pub, credentials, rules, force, bundled.has(msc.id), supAvg);
        if (cls.kind === "fallback") { allHandled = false; break; }
        if (cls.kind === "batch") built.push(cls.item);
        else { if (pub.status !== "removed") skippedChannels.push({ channel: pub.channelId, note: cls.note }); if (cls.clearPend) skips.push(cls.clearPend); }
      }
      if (!allHandled) { fallback.push(mscId); done++; continue; } // per-ürün yol tüm pub'ları yeniden ele alır
      for (const skip of skippedChannels) {
        observation.record(skip.channel, [{ id: msc.id, name: msc.name ?? "", sku: msc.sku, at: Date.now(), state: "skipped", note: skip.note }]);
        await observation.settled(skip.channel, 1);
      }
      for (const s of skips) await clearPublicationPending(tid, s.pubId, s.pend).catch(() => {});
      for (const it of built) { const a = batchByChannel.get(it.channelId) ?? []; a.push(it); batchByChannel.set(it.channelId, a); }
      done++;
    }
    // 2) Batch'leri kanal başına gönder: site ayarına göre chunk + ADAPTİF küçülme (413) + pacing/deadline.
    for (const [channelId, items] of batchByChannel) {
      if (stop) break;
      const c = await getCred(channelId); if (!c) continue;
      const { batchSize, maxPerMin } = await getCfg(channelId);
      if (maxPerMin > 0) anyThrottle = true;
      let cap = batchSize; // sitenin batch limiti bizimkinden küçükse (413) küçülür
      let i = 0;
      while (i < items.length) {
        // Throttle DEADLINE: maxPerMin ile uzarsa besleme (15dk)/manuel bütçesini aşmasın + paylaşımlı drain'i
        // uzun süre bloklamasın → kalan pending kalır, sonraki tur devam eder (CAS ile değer kaybı yok).
        if (anyThrottle && Date.now() - startTs > THROTTLE_DEADLINE_MS) { stop = true; break; }
        const chunk = items.slice(i, i + cap);
        let advance = true;
        const beforeUpdated = updated, beforeFailed = failed;
        let unapplied = 0;
        await observation.sending(channelId, chunk.map(it => ({ id: it.mscId, name: it.name ?? "", sku: it.sku, ...it.observationValues, price: it.wooPriceToSync, stock: it.wantStock ? it.wooQty : null })));
        try {
          const r = await wooRequest(c, "/products/batch", { method: "POST", body: JSON.stringify({ update: chunk.map((x) => x.body) }) });
          if (r.ok) {
            const j = (await r.json().catch(() => null)) as { update?: unknown[] } | null;
            const res = await processWooBatchResults(tid, chunk, j?.update ?? [], source, observation);
            updated += res.updated; failed += res.failed; changed += res.changed; unapplied += res.unapplied;
          } else {
            const eb = await r.text().catch(() => "");
            // 413 / entity-too-large: sitenin woocommerce_rest_batch_items_limit'i cap'ten küçük → cap'i YARILA,
            // AYNI konumdan daha küçük parti dene → sonsuz 413 yerine sitenin limitine yakınsa (bu sitede sync DURMAZ).
            if ((r.status === 413 || /entity_too_large|rest_request_entity/i.test(eb)) && cap > 1) {
              cap = Math.max(1, Math.floor(cap / 2)); advance = false;
            } else {
              // Diğer tüm-batch reddi (WAF/5xx/kimlik) → hepsi başarısız + backoff; pending korunur → sonraki tur.
              observation.record(channelId, chunk.map(it => ({ id: it.mscId, name: it.name ?? "", sku: it.sku, ...it.observationValues, price: it.wooPriceToSync, stock: it.wantStock ? it.wooQty : null, at: Date.now(), state: "error", note: `Woo ${r.status}: ${eb.replace(/\s+/g, " ").slice(0, 160)}` })));
              for (const it of chunk) { failed++; await bumpPublicationSyncAttempt(tid, it.pubId).catch(() => {}); }
              await insertSyncLogs(tid, [{ channelId, mscId: chunk[0].mscId, sku: chunk[0].sku ?? "", action: "error", source, note: `Woo /products/batch ${r.status}: ${eb.replace(/\s+/g, " ").slice(0, 160)} (${chunk.length} ürün yeniden denenecek)` }]).catch(() => {});
            }
          }
        } catch (e) {
          observation.record(channelId, chunk.map(it => ({ id: it.mscId, name: it.name ?? "", sku: it.sku, ...it.observationValues, price: it.wooPriceToSync, stock: it.wantStock ? it.wooQty : null, at: Date.now(), state: "error", note: (e as Error).message })));
          for (const it of chunk) { failed++; await bumpPublicationSyncAttempt(tid, it.pubId).catch(() => {}); }
          await insertSyncLogs(tid, [{ channelId, mscId: chunk[0].mscId, sku: chunk[0].sku ?? "", action: "error", source, note: `Woo /products/batch hata: ${(e as Error).message}` }]).catch(() => {});
        }
        if (advance) {
          i += chunk.length;
          await observation.settled(channelId, chunk.length, updated - beforeUpdated, failed - beforeFailed + unapplied);
        }
        // Hız sınırı: dakikada en fazla maxPerMin ürün → chunk başına bekle (tek uyku ≤30 sn ile sınırlı).
        if (maxPerMin > 0 && advance) { const waitMs = Math.min(30_000, Math.ceil((chunk.length / maxPerMin) * 60_000)); if (waitMs > 0) await sleep(waitMs); }
      }
    }
    // 3) Batch'lenemeyenler (içerik/SmartStore/pazaryeri) → mevcut, DOKUNULMAMIŞ per-ürün yol. Deadline'da atla (pending kalır).
    // Pazaryeri fiyat/stok istekleri pencere boyunca biriktirilir, pencere sonunda kanal başına toplu gider.
    const mpCollector = new MpBatchCollector();
    if (!stop) for (const mscId of fallback) {
      try { const r = await syncPublishedPricesFor(tid, mscId, source, channelId, observation, undefined, mpCollector); updated += r.updated; failed += r.failed; changed += r.changed ?? 0; lastName = r.name ?? lastName; }
      catch (e) { failed++; console.error(`[sync-many] ${mscId}: ${(e as Error).message}`); }
    }
    if (mpCollector.size) {
      try { const fr = await mpCollector.flush(); updated += fr.updated; failed += fr.failed; changed += fr.changed; }
      catch (e) { console.error(`[sync-many] pazaryeri toplu gönderim: ${(e as Error).message}`); }
    }
    if (onProgress) { try { await onProgress({ done, total, updated, failed, changed, currentName: lastName }); } catch { /* best-effort */ } }
    if (stop) break;
  }
  return { products: total, updated, failed, changed };
  } finally { await observation.finish(); }
}

/** Bir batch'in durumu bu süreden uzun (dk) çözülemezse izlemeden düşürülür — sağlayıcı sorgu ucu batch id'yi
 *  tanımıyorsa (ör. Hepsiburada fiyat/stok id'si ürün-durum ucunda çözülmez) sonsuz sorgu/sızıntıyı önler. */
const MP_BATCH_MAX_AGE_MS = 45 * 60_000;

/** Açık (gönderilmiş ama sonucu doğrulanmamış) pazaryeri batch'lerini uzlaştırır (worker reconcile pass).
 *  getBatchStatus ile: done&&failed=0 → teyit (batchId temizle + attempts=0); failed → last_synced sıfırla +
 *  pending + backoff (+1) + hata logu; pending → yaş sınırına kadar bırak, aşınca izlemeyi bırak (optimistik
 *  değer korunur). TÜM batch-id yazımları CAS'li (markPublicationBatch*): reconcile beklerken drain yeni bir
 *  batch bastıysa eskisinin sonucu YENİsinin izlemesini EZMEZ. rows: listOpenMpBatchPublications tek-tenant dilimi. */
export async function reconcileMarketplaceBatches(
  tid: string, rows: { pubId: string; mscId: string; channelId: string; mpBatchId: string; externalSku: string | null; mpBatchAt: Date | null }[],
): Promise<{ confirmed: number; failed: number; pending: number; expired: number }> {
  let confirmed = 0, failed = 0, pending = 0, expired = 0;
  const ageMs = (at: Date | null) => (at ? Date.now() - new Date(at).getTime() : Infinity);
  for (const row of rows) {
    const c = await getChannelCredentials(tid, row.channelId);
    // Kanal çözülemedi/pazaryeri değil/pasif → izlemeyi bırak (CAS'li), aksi hâlde sonsuz seçilir.
    if (!c || !isMarketplace(c.type)) { await markPublicationBatchDone(tid, row.pubId, row.mpBatchId).catch(() => {}); continue; }
    let res: { status: "pending" | "done" | "failed"; total: number; failed: number; errors: string[] } | null = null;
    try { res = await getMarketplaceAdapter(c.type).getBatchStatus(c, row.mpBatchId, { barcode: row.externalSku ?? undefined }); }
    catch { res = null; } // geçici sorgu hatası → pending gibi ele al (yaş sınırı yine de uygulanır)
    // "Çözüldü" = pending değil (done ya da failed). BAŞARISIZLIK sinyali res.failed>0 (öğe düzeyi) YA DA
    // status="failed" (tüm-görev reddi) — sağlayıcılar farklı kodluyor: Trendyol/HB failed>0'ı status:"failed"
    // içine katlar; N11 ise SKU reddinde {status:"done", failed:1} döndürür. Bu yüzden dallanma res.failed>0
    // üzerinden yapılır — aksi halde N11 SKU-hatası ne confirmed ne failed olup 45dk sonra 'başarı varsayılıp'
    // sessizce sapardı (yanlış fiyat/stok pazaryerinde kalır).
    const resolved = !!res && res.status !== "pending";
    if (resolved && res!.status === "done" && res!.failed === 0) {
      confirmed++;
      await markPublicationBatchDone(tid, row.pubId, row.mpBatchId).catch(() => {}); // teyit → izlemeyi bırak + attempts=0
    } else if (resolved && (res!.failed > 0 || res!.status === "failed")) {
      // FAILED (status="failed" YA DA done ama failed>0): gönderilen fiyat/stok UYGULANMADI. Yeniden gönderilmek
      // üzere sıfırla (backoff büyür — keepAttempts sayesinde +1'ler birikir). CAS: daha yeni batch geldiyse dokunma.
      failed++;
      await markPublicationBatchFailed(tid, row.pubId, row.mpBatchId).catch(() => {});
      await insertSyncLogs(tid, [{ channelId: row.channelId, mscId: row.mscId, sku: row.externalSku ?? "", action: "error", source: "feed-sync", note: `Pazaryeri batch başarısız (${res!.failed}/${res!.total}) — yeniden denenecek: ${(res!.errors ?? []).slice(0, 3).join(" | ").slice(0, 240)}` }]).catch(() => {});
    } else if (ageMs(row.mpBatchAt) > MP_BATCH_MAX_AGE_MS) {
      // Uzun süredir çözülemeyen (pending/hata/durumu tanınmayan) batch → izlemeyi bırak (optimistik değer kalır).
      expired++;
      await markPublicationBatchDone(tid, row.pubId, row.mpBatchId).catch(() => {});
      await insertSyncLogs(tid, [{ channelId: row.channelId, mscId: row.mscId, sku: row.externalSku ?? "", action: "error", source: "feed-sync", note: "Pazaryeri batch durumu 45 dk içinde doğrulanamadı — izleme bırakıldı (gönderilen değer varsayıldı)." }]).catch(() => {});
    } else {
      pending++; // henüz genç + hâlâ pending/geçici hata → sonraki turda tekrar sorgula
    }
  }
  return { confirmed, failed, pending, expired };
}
