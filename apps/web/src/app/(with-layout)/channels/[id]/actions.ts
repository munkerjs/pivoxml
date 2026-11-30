"use server";
import { getChannelCredentials, getChannel, listChannelPublishedProductIds, listChannelPublishedMscIds, setChannelSettings, listMscMarginsForChannel, listChannelWooToMsc, getChannelProductLabels, cleanupChannelDeletedPublications, countChannelPendingSync, listMscsByIdsOrSkus, reconcileFeedMatch, listShippingCarriers, getOrderFrozenItemCosts, findMscsByExactNames, type ChannelCredentials, type MscRow } from "@velocity/db";
import { randomBytes } from "node:crypto";
import { currentTenantId } from "@/lib/tenant";
import { enqueueManualSync } from "@/lib/manualSync/queue";
import { readForceSyncProgress, writeForceSyncProgress, type ForceSyncProgress } from "@/lib/manualSync/progress";
import { getWooApiMetrics, type WooApiMetrics } from "@/lib/woo/apiMetrics";

/** Site detayı > "REST API": bu siteye yapılan canlı WooCommerce/WP REST API çağrı telemetrisi (Redis).
 *  getChannelCredentials tenant-kapsamlı → başka tenant'ın kanalı okunamaz (yetki). Origin ile anahtarlanır. */
export async function getSiteApiMetrics(channelId: string): Promise<WooApiMetrics | null> {
  const tid = await currentTenantId();
  if (!tid || !channelId) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return null;
  const m = await getWooApiMetrics(c.storeUrl);
  // Son çağrılardaki güncellenen ürün id'lerini ad+SKU'ya çöz → panelde "hangi ürün güncelleniyor" görünür.
  const pids = Array.from(new Set(m.recent.map((r) => r.pid).filter((p): p is number => !!p)));
  if (pids.length) m.labels = await getChannelProductLabels(tid, channelId, pids).catch(() => ({}));
  return m;
}

/** Bu SİTEYE yayınlanmış TÜM ürünlerin fiyat/stoğunu — last_synced'e bakmadan, değişmese bile — ZORLA
 *  yeniden gönderir. Arka planda worker işler; kanal başına tek iş (üst üste basılırsa çalışan devam eder). */
export async function forceSyncChannelPublished(channelId: string): Promise<{ ok: boolean; count?: number; alreadyRunning?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId); // IDOR: kanal bu tenant'a mı ait
  if (!ch) return { ok: false, error: "Kanal bulunamadı." };
  const ids = await listChannelPublishedMscIds(tid, channelId);
  if (ids.length === 0) return { ok: true, count: 0 };
  const r = await enqueueManualSync({ tenantId: tid, trigger: "manual", channelId });
  // Yeni işse paneli hemen "sıraya alındı" göster (worker başlayınca "running"e döner).
  if (r.queued) await writeForceSyncProgress(tid, channelId, { state: "queued", total: ids.length, processed: 0, sent: 0, changed: 0, failed: 0, startedAt: Date.now(), finishedAt: null, current: null });
  return { ok: true, count: ids.length, alreadyRunning: !r.queued };
}

/** Site detayı canlı panel: kanal force-sync'inin şu anki ilerlemesi (Redis; yoksa null). */
export async function getForceSyncProgress(channelId: string): Promise<ForceSyncProgress | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return readForceSyncProgress(tid, channelId);
}
import { computeMscPricing, type MarginType } from "@/lib/msc/pricing";
import { presetTrackingTemplate } from "@/lib/shipping-carriers/presets";
import { pivoseoAllowedFields, forgetPivoseo } from "@/lib/channels/pivoseo";
import { PIVOSEO_ALL_FIELDS, PIVOSEO_SAFE_FIELDS } from "@/lib/channels/pivoseoFields";
import { wooRequest, vstRequest, getVstStatus, type VstStatus } from "@/lib/woo/client";
import { resolveKitColors, type BrandKit } from "@/lib/brandKits";
import { DEFAULT_BUNDLE_STYLE, type BundleStyle, DEFAULT_AUTH_SELLER_STYLE, type AuthSellerStyle, DEFAULT_WHATSAPP, type WhatsappCfg } from "@/lib/storefront/types";
import { velocityPluginZipUrl, velocityThemeZipUrl, VELOCITY_PLUGIN_VERSION, VELOCITY_THEME_VERSION, PIVOAFFILIATE_THEME_SLUG } from "@/lib/storefront/theme";
import { ensureSiteLatest } from "../../marketing/store-builder/actions";
import { publicZipSha256 } from "@/lib/storefront/zipHash";
import { smartRequest } from "@/lib/smartstore/client";

/** SmartStore OrderStatusId → Woo benzeri durum slug'ı (ortak durum etiketleri/filtresi çalışsın diye). */
const SMART_STATUS: Record<number, string> = { 10: "pending", 20: "processing", 30: "completed", 40: "cancelled" };

/** SmartStore (OData) siparişlerini WooOrder biçimine getirir — SALT-OKUNUR listeleme. */
async function fetchSmartOrders(c: ChannelCredentials): Promise<{ ok: boolean; orders?: WooOrder[]; error?: string }> {
  try {
    const res = await smartRequest(c, `/Orders?$top=100&$orderby=CreatedOnUtc desc&$expand=BillingAddress($select=FirstName,LastName,Email)`);
    if (!res.ok) return { ok: false, error: await smartErr(res) };
    const j = (await res.json()) as { value?: Record<string, unknown>[] };
    const orders = (j.value ?? []).map((o) => {
      const b = o.BillingAddress as { FirstName?: string; LastName?: string; Email?: string } | undefined;
      const statusId = Number(o.OrderStatusId ?? 0);
      return {
        id: Number(o.Id), number: String(o.OrderNumber || o.Id), status: SMART_STATUS[statusId] ?? `smart-${statusId}`,
        total: String(o.OrderTotal ?? ""), currency: String(o.CustomerCurrencyCode ?? o.CurrencyCode ?? "TRY"),
        customer: `${b?.FirstName ?? ""} ${b?.LastName ?? ""}`.trim() || "—", email: String(b?.Email ?? ""),
        origin: "SmartStore", date: String(o.CreatedOnUtc ?? ""),
      } as WooOrder;
    });
    return { ok: true, orders };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
async function smartErr(res: Response): Promise<string> {
  try { const j = await res.json() as { error?: { message?: string } }; return j.error?.message ?? `SmartStore ${res.status}`; }
  catch { return `SmartStore ${res.status}`; }
}

export interface WooProduct {
  id: number; name: string; sku: string; price: string; regularPrice: string; salePrice: string;
  stock: number | null; stockStatus: string; status: string; image: string | null; permalink: string; totalSales: number; categoryIds: number[];
}
export interface WooOrderItem { productId: number; sku: string; qty: number; total: number }
export interface WooOrder { id: number; number: string; status: string; total: string; currency: string; customer: string; email: string; origin: string; date: string; items?: WooOrderItem[] }

/** Woo sipariş line_items → kâr hesabı için {productId, sku, qty, total(KDV hariç satır tutarı)}. */
function orderItems(o: Record<string, unknown>): WooOrderItem[] {
  const li = Array.isArray(o.line_items) ? (o.line_items as Record<string, unknown>[]) : [];
  return li.map((l) => ({ productId: Number(l.product_id ?? 0) || 0, variationId: Number(l.variation_id ?? 0) || 0, sku: String(l.sku ?? "").trim(), qty: Number(l.quantity ?? 0) || 0, total: parseFloat(String(l.total ?? "0")) || 0 }));
}

/** Woo sipariş meta'sından menşe (attribution) kaynağını çıkarır. */
function orderOrigin(o: Record<string, unknown>): string {
  const meta = (o.meta_data as { key?: string; value?: unknown }[] | undefined) ?? [];
  const get = (k: string) => meta.find((m) => m.key === k)?.value;
  const src = get("_wc_order_attribution_utm_source") ?? get("_wc_order_attribution_source_type");
  const s = src == null ? "" : String(src).trim();
  return s && s !== "(none)" ? s : "Doğrudan";
}

async function cred(channelId: string): Promise<ChannelCredentials | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getChannelCredentials(tid, channelId);
}
/** wooProductId → mscId eşlemesi (bizden yayınlanan ürünler MSC detayına yönlendirilir). */
export async function getProductMscMap(channelId: string): Promise<Record<number, string>> {
  const tid = await currentTenantId();
  if (!tid) return {};
  try {
    const rows = await listChannelWooToMsc(tid, channelId);
    const map: Record<number, string> = {};
    for (const r of rows) map[r.wooId] = r.mscId;
    return map;
  } catch { return {}; }
}

/** Kanaldaki ürünlerin kâr marjı ayarları (wooProductId → { marginType, marginValue }). */
export async function getProductMargins(channelId: string): Promise<Record<number, { marginType: string; marginValue: string | null }>> {
  const tid = await currentTenantId();
  if (!tid) return {};
  try {
    const rows = await listMscMarginsForChannel(tid, channelId);
    const map: Record<number, { marginType: string; marginValue: string | null }> = {};
    for (const r of rows) map[r.wooId] = { marginType: r.marginType, marginValue: r.marginValue };
    return map;
  } catch { return {}; }
}

/** Woo sembolü HTML-entity döner (ör. "&#8378;" = ₺). Gerçek karaktere çevir. */
function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ");
}

/** Görünen sayfadaki SKU'ları havuzla eşleştir → net maliyet (Ürünler sekmesinde Maliyet/Kâr/Marj için). Salt-okunur. */
export async function fetchPoolCosts(skus: string[]): Promise<Record<string, { costTry: number | null; feedName: string | null }>> {
  const tid = await currentTenantId();
  if (!tid || skus.length === 0) return {};
  try {
    const m = await reconcileFeedMatch(tid, skus);
    const out: Record<string, { costTry: number | null; feedName: string | null }> = {};
    for (const [k, v] of Object.entries(m)) out[k] = { costTry: v.costTry, feedName: v.feedName };
    return out;
  } catch { return {}; }
}

/** MSC-tabanlı maliyet: sipariş satırlarının BİRİM net maliyetini kartın kendi verisinden verir
 *  (Woo ürün-id → MSC üzerinden; SKU yedek). Havuz aramasından daha doğru + manuel ürünleri de kapsar. */
export async function fetchMscCostBasis(channelId: string, productIds: number[], skus: string[]): Promise<{ byWoo: Record<number, number>; bySku: Record<string, number> }> {
  const tid = await currentTenantId();
  if (!tid) return { byWoo: {}, bySku: {} };
  const n = (v: string | null | undefined) => parseFloat(v ?? "") || 0;
  const unitCost = (m: MscRow) => computeMscPricing({
    listPrice: n(m.listPrice), fxRate: n(m.fxRate) || 1,
    discounts: [m.discount1, m.discount2, m.discount3, m.discount4, m.discount5].map(n),
    supplierMargin: n(m.supplierMargin), marginValue: n(m.marginValue),
    marginType: m.marginType as MarginType, vatRate: n(m.vatRate), extraShipping: n(m.extraShipping),
  }).netCostTRY;
  try {
    const wooToMsc = await listChannelWooToMsc(tid, channelId); // [{wooId, mscId}]
    const wanted = new Set(productIds.filter(Boolean));
    const rel = wooToMsc.filter((m) => wanted.has(m.wooId));
    const mscs = await listMscsByIdsOrSkus(tid, rel.map((m) => m.mscId), skus);
    const costById = new Map(mscs.map((m) => [m.id, unitCost(m)]));
    const byWoo: Record<number, number> = {};
    for (const m of rel) { const c = costById.get(m.mscId); if (c != null) byWoo[m.wooId] = c; }
    const bySku: Record<string, number> = {};
    for (const m of mscs) { if (m.sku) bySku[m.sku] = unitCost(m); }
    return { byWoo, bySku };
  } catch { return { byWoo: {}, bySku: {} }; }
}

/** Sipariş anındaki birim tedarikçi maliyetleri (sipariş havuzunda donmuş). Sipariş henüz havuza düşmediyse null. */
export async function fetchOrderFrozenCosts(channelId: string, orderId: number): Promise<{ recordedAt: string; items: { name: string; sku: string; unitCost: number | null; mscId: string | null; mscSku: string | null; mscName: string | null; mscImage: string | null }[] } | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  try {
    const r = await getOrderFrozenItemCosts(tid, channelId, String(orderId));
    if (!r) return null;
    return { recordedAt: r.syncedAt.toISOString(), items: r.items.map((i) => ({ name: i.productName ?? "", sku: i.sku ?? "", unitCost: i.unitCost == null ? null : Number(i.unitCost), mscId: i.mscId ?? null, mscSku: i.mscSku ?? null, mscName: i.mscName ?? null, mscImage: i.mscImage ?? null })) };
  } catch { return null; }
}

/** Sipariş kalemlerindeki ürünler sitede hâlâ duruyor mu? Woo'ya tek istekle sorar (status=any).
 *  removed = ürün silinmiş / çöpte / id yok; unpublished = taslak/özel/beklemede. Yayındakiler dönmez. Hata → {} (etiket gösterilmez). */
export async function fetchOrderProductSiteState(channelId: string, productIds: number[]): Promise<Record<number, "removed" | "unpublished">> {
  const c = await cred(channelId);
  if (!c || c.type !== "woocommerce") return {};
  const ids = [...new Set(productIds.filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 100);
  const out: Record<number, "removed" | "unpublished"> = {};
  if (productIds.some((id) => !id)) out[0] = "removed"; // Woo kalemde ürün id'si yoksa ürün silinmiştir
  if (!ids.length) return out;
  try {
    const res = await wooRequest(c, `/products?include=${ids.join(",")}&status=any&per_page=100&_fields=id,status`);
    if (!res.ok) return {};
    const rows = (await res.json().catch(() => null)) as { id?: number; status?: string }[] | null;
    if (!Array.isArray(rows)) return {};
    const byId = new Map(rows.map((r) => [Number(r.id), String(r.status ?? "")]));
    for (const id of ids) {
      const st = byId.get(id);
      if (st === undefined || st === "trash") out[id] = "removed";
      else if (st !== "publish") out[id] = "unpublished";
    }
    return out;
  } catch { return {}; }
}

/** Sipariş kalemi yedeği: kart bağı yoksa ürün adıyla birebir eşleşen kart (anahtar = küçük harf ad). */
export async function fetchMscByOrderNames(names: string[]): Promise<Record<string, { id: string; sku: string | null; image: string | null }>> {
  const tid = await currentTenantId();
  if (!tid) return {};
  try { return await findMscsByExactNames(tid, names); } catch { return {}; }
}

/** Sipariş detayı "Alanları düzenle": ürün kartlarının mevcut Ekstra Kâr tipi/değeri (modalda ön-doldurma). */
export async function fetchMscMarginInfo(mscIds: string[]): Promise<Record<string, { marginType: string; marginValue: string | null; name: string }>> {
  const tid = await currentTenantId();
  if (!tid || !mscIds.length) return {};
  try {
    const rows = await listMscsByIdsOrSkus(tid, mscIds.slice(0, 100), []);
    return Object.fromEntries(rows.map((m) => [m.id, { marginType: String(m.marginType ?? "percent"), marginValue: m.marginValue ?? null, name: m.name }]));
  } catch { return {}; }
}

/** Sipariş kalemlerini ürün kartına (MSC) çözer → detay linki için. Woo ürün id (kanal yayını) → mscId, ayrıca SKU → mscId. */
export async function fetchMscIdsForOrder(channelId: string, productIds: number[], skus: string[]): Promise<{ byWoo: Record<number, string>; bySku: Record<string, string> }> {
  const tid = await currentTenantId();
  if (!tid) return { byWoo: {}, bySku: {} };
  try {
    const wooToMsc = await listChannelWooToMsc(tid, channelId); // [{wooId, mscId}]
    const wanted = new Set(productIds.filter(Boolean));
    const rel = wooToMsc.filter((m) => wanted.has(m.wooId));
    const mscs = await listMscsByIdsOrSkus(tid, rel.map((m) => m.mscId), skus);
    const validIds = new Set(mscs.map((m) => m.id));
    const byWoo: Record<number, string> = {};
    for (const m of rel) { if (validIds.has(m.mscId)) byWoo[m.wooId] = m.mscId; }
    const bySku: Record<string, string> = {};
    for (const m of mscs) { if (m.sku) bySku[m.sku] = m.id; }
    return { byWoo, bySku };
  } catch { return { byWoo: {}, bySku: {} }; }
}

/** Mağaza para birimi (kod + sembol) — Woo /data/currencies/current. */
export async function getStoreCurrency(channelId: string): Promise<{ code: string; symbol: string }> {
  const c = await cred(channelId);
  if (!c) return { code: "", symbol: "" };
  try {
    const res = await wooRequest(c, "/data/currencies/current");
    if (!res.ok) return { code: "", symbol: "" };
    const j = (await res.json()) as { code?: string; symbol?: string };
    return { code: String(j.code ?? ""), symbol: decodeHtmlEntities(String(j.symbol ?? "")) };
  } catch { return { code: "", symbol: "" }; }
}
async function errMsg(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try { const j = await res.json(); if (j?.message) m = String(j.message); } catch { /* json değil */ }
  return m;
}

/** SmartStore: yalnız BİZİM o kanala yayınladığımız ürünleri listeler (tüm mağaza değil). */
async function fetchSmartProducts(c: ChannelCredentials, channelId: string, search?: string): Promise<{ ok: boolean; products?: WooProduct[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = await listChannelPublishedProductIds(tid, channelId);
  if (ids.length === 0) return { ok: true, products: [] };
  const products: WooProduct[] = [];
  const CHUNK = 40;
  try {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const filter = ids.slice(i, i + CHUNK).map((id) => `Id eq ${id}`).join(" or ");
      const res = await smartRequest(c, `/Products?$filter=${encodeURIComponent(filter)}&$top=100&$select=Id,Name,Sku,Price,StockQuantity,Published`);
      if (!res.ok) return { ok: false, error: await smartErr(res) };
      const j = (await res.json()) as { value?: Record<string, unknown>[] };
      for (const p of j.value ?? []) {
        const stock = p.StockQuantity == null ? null : Number(p.StockQuantity);
        products.push({
          id: Number(p.Id), name: String(p.Name ?? ""), sku: String(p.Sku ?? ""),
          price: String(p.Price ?? ""), regularPrice: String(p.Price ?? ""),
          stock, stockStatus: (stock ?? 0) > 0 ? "instock" : "outofstock",
          status: p.Published ? "publish" : "draft", image: null, permalink: "", totalSales: 0, salePrice: "", categoryIds: [],
        });
      }
    }
    const q = (search ?? "").trim().toLocaleLowerCase("tr");
    return { ok: true, products: q ? products.filter((p) => p.name.toLocaleLowerCase("tr").includes(q) || p.sku.toLowerCase().includes(q.toLowerCase())) : products };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchSiteProducts(channelId: string, page = 1, search?: string): Promise<{ ok: boolean; products?: WooProduct[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore") return fetchSmartProducts(c, channelId, search); // sadece bizim yayınladıklarımız
  try {
    const qs = new URLSearchParams({ per_page: "20", page: String(page), ...(search ? { search } : {}) });
    const res = await wooRequest(c, `/products?${qs.toString()}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const arr = (await res.json()) as Record<string, unknown>[];
    return {
      ok: true, products: arr.map((p) => ({
        id: Number(p.id), name: String(p.name ?? ""), sku: String(p.sku ?? ""), price: String(p.price ?? ""),
        regularPrice: String(p.regular_price ?? ""), stock: p.stock_quantity == null ? null : Number(p.stock_quantity),
        stockStatus: String(p.stock_status ?? ""), status: String(p.status ?? ""),
        image: (p.images as { src?: string }[] | undefined)?.[0]?.src ?? null, permalink: String(p.permalink ?? ""), totalSales: Number(p.total_sales ?? 0),
        salePrice: String(p.sale_price ?? ""), categoryIds: (p.categories as { id?: number }[] | undefined)?.map((c) => Number(c.id)) ?? [],
      })),
    };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface SiteProductFilters { sku?: string; status?: string; stockStatus?: string; minPrice?: string; maxPrice?: string }

/** Site detayı Ürünler grid'i (DataGrid): sayfalı + arama + filtre + toplam sayı. Woo'da REST filtreleri, SmartStore'da bizim yayınladıklarımız. */
export async function fetchSiteProductsPage(
  channelId: string,
  q: { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } },
  filters?: SiteProductFilters,
): Promise<{ ok: boolean; rows?: WooProduct[]; total?: number; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore") {
    const r = await fetchSmartProducts(c, channelId, q.search);
    if (!r.ok) return { ok: false, error: r.error };
    const all = r.products ?? [];
    const start = q.pageIndex * q.pageSize;
    return { ok: true, rows: all.slice(start, start + q.pageSize), total: all.length };
  }
  const f = filters ?? {};
  const params = new URLSearchParams({ per_page: String(q.pageSize), page: String(q.pageIndex + 1) });
  if (q.search) params.set("search", q.search);
  if (f.sku) params.set("sku", f.sku);
  if (f.status) params.set("status", f.status);
  if (f.stockStatus) params.set("stock_status", f.stockStatus);
  if (f.minPrice) params.set("min_price", f.minPrice);
  if (f.maxPrice) params.set("max_price", f.maxPrice);
  const orderby: Record<string, string> = { name: "title", price: "price" };
  if (q.sort && orderby[q.sort.id]) { params.set("orderby", orderby[q.sort.id]); params.set("order", q.sort.desc ? "desc" : "asc"); }
  try {
    const res = await wooRequest(c, `/products?${params.toString()}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const total = Number(res.headers.get("X-WP-Total") ?? 0);
    const arr = (await res.json()) as Record<string, unknown>[];
    return {
      ok: true, total, rows: arr.map((p) => ({
        id: Number(p.id), name: String(p.name ?? ""), sku: String(p.sku ?? ""), price: String(p.price ?? ""),
        regularPrice: String(p.regular_price ?? ""), stock: p.stock_quantity == null ? null : Number(p.stock_quantity),
        stockStatus: String(p.stock_status ?? ""), status: String(p.status ?? ""),
        image: (p.images as { src?: string }[] | undefined)?.[0]?.src ?? null, permalink: String(p.permalink ?? ""), totalSales: Number(p.total_sales ?? 0),
        salePrice: String(p.sale_price ?? ""), categoryIds: (p.categories as { id?: number }[] | undefined)?.map((c) => Number(c.id)) ?? [],
      })),
    };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function fetchSiteOrders(channelId: string, page = 1): Promise<{ ok: boolean; orders?: WooOrder[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore") return fetchSmartOrders(c); // SmartStore: salt-okunur OData listeleme
  try {
    const res = await wooRequest(c, `/orders?per_page=100&page=${page}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const arr = (await res.json()) as Record<string, unknown>[];
    return {
      ok: true, orders: arr.map((o) => {
        const b = o.billing as { first_name?: string; last_name?: string; email?: string } | undefined;
        return {
          id: Number(o.id), number: String(o.number ?? o.id), status: String(o.status ?? ""), total: String(o.total ?? ""),
          currency: String(o.currency ?? ""), customer: `${b?.first_name ?? ""} ${b?.last_name ?? ""}`.trim() || "—",
          email: String(b?.email ?? ""), origin: orderOrigin(o), date: String(o.date_created ?? ""), items: orderItems(o),
        };
      }),
    };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface SiteOrderFilters { status?: string; search?: string; from?: string; to?: string }
/** DataGrid için sayfalı + filtreli sipariş listesi (WooCommerce). SmartStore salt-okunur döner. */
export async function fetchSiteOrdersPage(channelId: string, q: { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } }, filters: SiteOrderFilters): Promise<{ ok: boolean; rows?: WooOrder[]; total?: number; readOnly?: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore") { const r = await fetchSmartOrders(c); return { ok: r.ok, rows: r.orders, total: r.orders?.length ?? 0, readOnly: true, error: r.error }; }
  try {
    const params = new URLSearchParams({ per_page: String(q.pageSize), page: String(q.pageIndex + 1) });
    if (filters.status) params.set("status", filters.status);
    const search = q.search || filters.search;
    if (search) params.set("search", search);
    if (filters.from) params.set("after", new Date(filters.from).toISOString());
    if (filters.to) params.set("before", new Date(filters.to + "T23:59:59").toISOString());
    if (q.sort) { params.set("orderby", q.sort.id === "total" ? "total" : q.sort.id === "number" ? "id" : "date"); params.set("order", q.sort.desc ? "desc" : "asc"); }
    const res = await wooRequest(c, `/orders?${params.toString()}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const total = Number(res.headers.get("x-wp-total") ?? 0);
    const arr = (await res.json()) as Record<string, unknown>[];
    const rows = arr.map((o) => {
      const b = o.billing as { first_name?: string; last_name?: string; email?: string } | undefined;
      return { id: Number(o.id), number: String(o.number ?? o.id), status: String(o.status ?? ""), total: String(o.total ?? ""), currency: String(o.currency ?? ""), customer: `${b?.first_name ?? ""} ${b?.last_name ?? ""}`.trim() || "—", email: String(b?.email ?? ""), origin: orderOrigin(o), date: String(o.date_created ?? "") };
    });
    return { ok: true, rows, total: Number.isFinite(total) && total > 0 ? total : rows.length };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
/** Toplu sipariş durumu değiştirme (Woo /orders/batch). Sayfa başına ≤100 sipariş. */
export async function bulkSetOrderStatus(channelId: string, ids: number[], status: string): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore") return { ok: false, error: "SmartStore siparişleri düzenlenemez." };
  if (!ids.length) return { ok: false, error: "Sipariş seçilmedi." };
  try {
    const res = await wooRequest(c, "/orders/batch", { method: "POST", body: JSON.stringify({ update: ids.slice(0, 100).map((id) => ({ id, status })) }) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ————————————————————————————————————————————————————————————————
// Sipariş yönetimi (tam kapsamlı)
// ————————————————————————————————————————————————————————————————

export interface WooLineItem { id: number; productId: number; name: string; sku: string; quantity: number; total: string; image: string | null }
export interface WooFeeLine { id: number; name: string; total: string }
export interface WooAddress {
  name: string; company: string; address: string; city: string; state: string; postcode: string; country: string; phone: string; email: string;
  // Düzenleme için ham WooCommerce alanları (name/address yukarıda gösterim için birleşik).
  firstName: string; lastName: string; address1: string; address2: string;
}
/** Velocity eklentisinin ödeme sayfasında topladığı fatura kimliği (sipariş meta'sı, `_billing_*`). */
export interface WooInvoiceInfo { type: "bireysel" | "kurumsal" | ""; tckn: string; firma: string; vergiDairesi: string; vergiNo: string }
/** Adres düzenleme gövdesi (WooCommerce billing/shipping alan adlarıyla; state = "TR34" gibi il kodu, city = ilçe). */
export interface OrderAddressInput {
  first_name: string; last_name: string; company: string; address_1: string; address_2: string;
  city: string; state: string; postcode: string; country: string; phone: string; email?: string;
}
export interface WooOrderNote { id: number; note: string; customerNote: boolean; date: string; author: string }
export interface WooOrderDetail {
  id: number; number: string; status: string; currency: string; total: string; subtotal: string; shippingTotal: string;
  discountTotal: string; totalTax: string; paymentMethodTitle: string; customerNote: string; date: string;
  billing: WooAddress; shipping: WooAddress; invoice: WooInvoiceInfo;
  lineItems: WooLineItem[]; feeLines: WooFeeLine[];
  origin: { source: string; medium: string; campaign: string; device: string; referrer: string; sourceType: string };
}

function addr(a: Record<string, unknown> | undefined): WooAddress {
  a = a ?? {};
  return {
    name: `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim(), company: String(a.company ?? ""),
    address: [a.address_1, a.address_2].filter(Boolean).join(" ").trim(), city: String(a.city ?? ""),
    state: String(a.state ?? ""), postcode: String(a.postcode ?? ""), country: String(a.country ?? ""),
    phone: String(a.phone ?? ""), email: String(a.email ?? ""),
    firstName: String(a.first_name ?? ""), lastName: String(a.last_name ?? ""),
    address1: String(a.address_1 ?? ""), address2: String(a.address_2 ?? ""),
  };
}
function metaVal(meta: { key?: string; value?: unknown }[], key: string): string {
  const m = meta.find((x) => x.key === key || x.key === `_${key}`);
  return m ? String(m.value ?? "") : "";
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapOrderDetail(o: Record<string, any>): WooOrderDetail {
  const meta = (o.meta_data ?? []) as { key?: string; value?: unknown }[];
  return {
    id: Number(o.id), number: String(o.number ?? o.id), status: String(o.status ?? ""), currency: String(o.currency ?? ""),
    total: String(o.total ?? ""), subtotal: String(o.line_items?.reduce?.((s: number, li: any) => s + parseFloat(li.subtotal ?? "0"), 0)?.toFixed?.(2) ?? ""),
    shippingTotal: String(o.shipping_total ?? ""), discountTotal: String(o.discount_total ?? ""), totalTax: String(o.total_tax ?? ""),
    paymentMethodTitle: String(o.payment_method_title ?? ""), customerNote: String(o.customer_note ?? ""), date: String(o.date_created ?? ""),
    billing: addr(o.billing), shipping: addr(o.shipping),
    invoice: {
      type: (["bireysel", "kurumsal"].includes(metaVal(meta, "billing_fatura_tipi")) ? metaVal(meta, "billing_fatura_tipi") : "") as WooInvoiceInfo["type"],
      tckn: metaVal(meta, "billing_tckn"), firma: metaVal(meta, "billing_firma"),
      vergiDairesi: metaVal(meta, "billing_vergi_dairesi"), vergiNo: metaVal(meta, "billing_vergi_no"),
    },
    lineItems: ((o.line_items ?? []) as any[]).map((li) => ({ id: Number(li.id), productId: Number(li.product_id ?? 0) || 0, name: String(li.name ?? ""), sku: String(li.sku ?? ""), quantity: Number(li.quantity ?? 0), total: String(li.total ?? ""), image: li.image?.src ?? null })),
    feeLines: ((o.fee_lines ?? []) as any[]).map((fl) => ({ id: Number(fl.id), name: String(fl.name ?? ""), total: String(fl.total ?? "") })),
    origin: {
      source: metaVal(meta, "wc_order_attribution_utm_source") || metaVal(meta, "wc_order_attribution_source_type"),
      medium: metaVal(meta, "wc_order_attribution_utm_medium"), campaign: metaVal(meta, "wc_order_attribution_utm_campaign"),
      device: metaVal(meta, "wc_order_attribution_device_type"), referrer: metaVal(meta, "wc_order_attribution_referrer"),
      sourceType: metaVal(meta, "wc_order_attribution_source_type"),
    },
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function getOrder(channelId: string, orderId: number): Promise<{ ok: boolean; order?: WooOrderDetail; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/orders/${orderId}`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true, order: mapOrderDetail((await res.json()) as Record<string, unknown>) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Woo PUT yanıtı güncel siparişi döndürür → istemci ek GET yapmadan doğrudan state'i tazeler. */
async function putOrder(channelId: string, orderId: number, body: Record<string, unknown>): Promise<{ ok: boolean; order?: WooOrderDetail; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/orders/${orderId}`, { method: "PUT", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true, order: mapOrderDetail((await res.json()) as Record<string, unknown>) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function setOrderStatus(channelId: string, orderId: number, status: string) { return putOrder(channelId, orderId, { status }); }

const ADDR_KEYS = ["first_name", "last_name", "company", "address_1", "address_2", "city", "state", "postcode", "country", "phone", "email"] as const;
const ADDR_LABEL: Record<string, string> = {
  first_name: "Ad", last_name: "Soyad", company: "Firma", address_1: "Adres", address_2: "Adres 2", city: "İlçe/Şehir", state: "İl",
  postcode: "Posta kodu", country: "Ülke", phone: "Telefon", email: "E-posta",
};
const clean = (v: unknown, max = 200) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

/** Sipariş fatura + teslimat adresini (ve Velocity fatura kimliğini) WooCommerce siparişine yazar. Yalnız DEĞİŞEN
 *  alanlar gönderilir; değişiklik özeti siparişe özel not olarak düşülür (kim/ne değişti izlenebilsin). İl kodu (TR34)
 *  ve ilçe, eklentinin ödeme sayfasıyla aynı yere yazılır (state + city, ilçe meta'sı `_billing_ilce`/`_shipping_ilce`). */
export async function updateOrderAddresses(channelId: string, orderId: number, input: {
  billing: OrderAddressInput; shipping: OrderAddressInput; invoice?: WooInvoiceInfo;
}): Promise<{ ok: boolean; order?: WooOrderDetail; error?: string }> {
  const cur = await getOrder(channelId, orderId);
  if (!cur.ok || !cur.order) return { ok: false, error: cur.error ?? "Sipariş alınamadı." };
  const before = cur.order;
  const rawOf = (a: WooAddress): Record<string, string> => ({
    first_name: a.firstName, last_name: a.lastName, company: a.company, address_1: a.address1, address_2: a.address2,
    city: a.city, state: a.state, postcode: a.postcode, country: a.country, phone: a.phone, email: a.email,
  });
  const body: Record<string, unknown> = {};
  const changes: string[] = [];
  for (const kind of ["billing", "shipping"] as const) {
    const prev = rawOf(before[kind]), next = input[kind], patch: Record<string, string> = {};
    for (const k of ADDR_KEYS) {
      if (k === "email" && kind === "shipping") continue;
      const v = clean(next[k as keyof OrderAddressInput], k === "address_1" || k === "address_2" ? 300 : 200);
      if (k === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, error: "Geçerli bir e-posta adresi girin." };
      if (v !== (prev[k] ?? "")) { patch[k] = v; changes.push(`${kind === "billing" ? "Fatura" : "Teslimat"} ${ADDR_LABEL[k]}: "${prev[k] || "—"}" → "${v || "—"}"`); }
    }
    if (Object.keys(patch).length) body[kind] = patch;
  }
  const meta: { key: string; value: string }[] = [];
  // İlçe eklentinin ödeme sayfasında ayrı meta'da da tutulur → city ile aynı tut.
  if ((body.billing as Record<string, string> | undefined)?.city !== undefined) meta.push({ key: "_billing_ilce", value: clean(input.billing.city) });
  if ((body.shipping as Record<string, string> | undefined)?.city !== undefined) meta.push({ key: "_shipping_ilce", value: clean(input.shipping.city) });
  if (input.invoice) {
    const inv = input.invoice, old = before.invoice;
    const type = inv.type === "kurumsal" ? "kurumsal" : inv.type === "bireysel" ? "bireysel" : "";
    const tckn = clean(inv.tckn, 40).replace(/\D/g, ""), vno = clean(inv.vergiNo, 40).replace(/\D/g, "");
    if (type === "bireysel" && tckn && tckn.length !== 11) return { ok: false, error: "TC Kimlik No 11 haneli olmalı." };
    if (type === "kurumsal" && (!clean(inv.firma) || !clean(inv.vergiDairesi) || !vno)) return { ok: false, error: "Kurumsal fatura için Firma Ünvanı, Vergi Dairesi ve Vergi No zorunlu." };
    if (type === "kurumsal" && vno.length !== 10 && vno.length !== 11) return { ok: false, error: "Vergi No 10 (VKN) ya da 11 (TCKN) haneli olmalı." };
    const pairs: [string, string, string, string][] = [
      ["_billing_fatura_tipi", "Fatura tipi", old.type, type], ["_billing_tckn", "TC Kimlik No", old.tckn, tckn],
      ["_billing_firma", "Firma ünvanı", old.firma, clean(inv.firma)], ["_billing_vergi_dairesi", "Vergi dairesi", old.vergiDairesi, clean(inv.vergiDairesi)],
      ["_billing_vergi_no", "Vergi no", old.vergiNo, vno],
    ];
    for (const [key, label, from, to] of pairs) if ((from ?? "") !== to) { meta.push({ key, value: to }); changes.push(`${label}: "${from || "—"}" → "${to || "—"}"`); }
    // Kurumsal ünvan WooCommerce'in kendi fatura firma alanına da yazılır (eklentinin ödeme davranışıyla aynı).
    if (type === "kurumsal" && clean(inv.firma) && clean(inv.firma) !== before.billing.company && !(body.billing as Record<string, string> | undefined)?.company) {
      body.billing = { ...(body.billing as Record<string, string> | undefined), company: clean(inv.firma) };
    }
  }
  if (meta.length) body.meta_data = meta;
  if (!Object.keys(body).length) return { ok: true, order: before };
  const r = await putOrder(channelId, orderId, body);
  if (r.ok) {
    await addOrderNote(channelId, orderId, `pivoxml: adres bilgileri güncellendi\n${changes.join("\n")}`.slice(0, 4000), false).catch(() => ({ ok: false }));
  }
  return r;
}

/** Siparişi "Kargoya Verildi" durumuna alır: kargo firması + takip no order meta'sına yazılır, müşteriye not düşülür.
 *  NOT: statusSlug'ın WooCommerce'de kayıtlı bir sipariş durumu olması gerekir (kargo takip eklentisi vb.). */
/** Sevkiyatta seçilebilecek kargo firmaları (Araçlar>Kargolar) — ad + takip URL şablonu ({tracking}). */
export async function listOrderCarriersAction(): Promise<{ id: string; name: string; trackingUrlTemplate: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const list = await listShippingCarriers(tid).catch(() => []);
  return list.map((c) => ({ id: c.id, name: c.name, trackingUrlTemplate: c.trackingUrlTemplate ?? "" }));
}

export async function setOrderShipped(channelId: string, orderId: number, carrier: string, tracking: string, statusSlug = "vst-shipped", trackingUrl = ""): Promise<{ ok: boolean; order?: WooOrderDetail; error?: string }> {
  // 1) Kargo bilgisini durumdan bağımsız garanti et (meta). Eklenti VST_Tracking bunları müşteri detayında
  //    "Kargonu Takip Et" butonu olarak da gösterir (_vst_tracking_* meta'ları).
  const meta: { key: string; value: string }[] = [
    { key: "_kargo_firma", value: carrier }, { key: "_kargo_takip_no", value: tracking },
    { key: "_vst_tracking_carrier", value: carrier }, { key: "_vst_tracking_number", value: tracking },
  ];
  if (trackingUrl) meta.push({ key: "_vst_tracking_url", value: trackingUrl });
  let r = await putOrder(channelId, orderId, { meta_data: meta });
  if (!r.ok) return r;
  // 2) Durumu "Kargoya Verildi" (vst-shipped) yap. Bu statü kayıtlı değilse (eklenti yok/pasif) statüyü
  //    DEĞİŞTİRME — sipariş meta+notu yazılı kalır. ASLA "completed"e düşürme (yanlışlıkla tamamlandı olmasın).
  const sr = await putOrder(channelId, orderId, { status: statusSlug });
  if (sr.ok) r = sr;
  const parts = [carrier ? `Kargo firması: ${carrier}` : "", tracking ? `Takip no: ${tracking}` : ""].filter(Boolean).join(" · ");
  await addOrderNote(channelId, orderId, `Siparişiniz kargoya verildi.${parts ? " " + parts : ""}`, true).catch(() => {});
  return r;
}
export async function addOrderProduct(channelId: string, orderId: number, productId: number, quantity: number) { return putOrder(channelId, orderId, { line_items: [{ product_id: productId, quantity }] }); }
export async function setOrderLineQty(channelId: string, orderId: number, itemId: number, quantity: number) { return putOrder(channelId, orderId, { line_items: [{ id: itemId, quantity }] }); }
export async function addOrderFee(channelId: string, orderId: number, name: string, total: string) { return putOrder(channelId, orderId, { fee_lines: [{ name, total }] }); }
export async function removeOrderFee(channelId: string, orderId: number, feeId: number) { return putOrder(channelId, orderId, { fee_lines: [{ id: feeId, name: null }] }); }
export async function setOrderCustomerNote(channelId: string, orderId: number, note: string) { return putOrder(channelId, orderId, { customer_note: note }); }

export async function getOrderNotes(channelId: string, orderId: number): Promise<{ ok: boolean; notes?: WooOrderNote[]; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/orders/${orderId}/notes`);
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    const arr = (await res.json()) as Record<string, unknown>[];
    return { ok: true, notes: arr.map((n) => ({ id: Number(n.id), note: String(n.note ?? ""), customerNote: !!n.customer_note, date: String(n.date_created ?? ""), author: String(n.author ?? "") })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
export async function addOrderNote(channelId: string, orderId: number, note: string, customerNote: boolean): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    const res = await wooRequest(c, `/orders/${orderId}/notes`, { method: "POST", body: JSON.stringify({ note, customer_note: customerNote }) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface WooProductPatch { name?: string; regular_price?: string; sale_price?: string; stock_quantity?: number; status?: string; categoryIds?: number[] }
export async function updateSiteProduct(channelId: string, productId: number, patch: WooProductPatch): Promise<{ ok: boolean; error?: string }> {
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  try {
    if (c.type === "smartstore") {
      const body: Record<string, unknown> = {};
      if (patch.name != null) body.Name = patch.name;
      if (patch.regular_price != null) body.Price = Number(patch.regular_price);
      if (patch.stock_quantity != null) body.StockQuantity = patch.stock_quantity;
      if (patch.status != null) body.Published = patch.status === "publish";
      const res = await smartRequest(c, `/Products(${productId})`, { method: "PATCH", body: JSON.stringify(body) });
      if (!res.ok && res.status !== 204) return { ok: false, error: await smartErr(res) };
      return { ok: true };
    }
    if (patch.name != null || patch.categoryIds != null) {
      const tid = await currentTenantId();
      const allowed = tid ? await pivoseoAllowedFields(tid, channelId) : null;
      if (allowed && ((patch.name != null && !allowed.includes("name")) || (patch.categoryIds != null && !allowed.includes("category"))))
        return { ok: false, error: "Bu sitede PivoSEO Companion kurulu ve ürün adı/kategorisi PivoSEO'ya bırakılmış. Site > Ayarlar > PivoSEO Companion'dan alan seçimini değiştirin." };
    }
    const body: Record<string, unknown> = {};
    if (patch.name != null) body.name = patch.name;
    if (patch.regular_price != null) body.regular_price = patch.regular_price;
    if (patch.sale_price != null) body.sale_price = patch.sale_price; // "" → indirim kaldırılır
    if (patch.stock_quantity != null) { body.stock_quantity = patch.stock_quantity; body.manage_stock = true; }
    if (patch.status != null) body.status = patch.status;
    if (patch.categoryIds != null) body.categories = patch.categoryIds.map((id) => ({ id }));
    const res = await wooRequest(c, `/products/${productId}`, { method: "PUT", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await errMsg(res) };
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Site detayı İzinler sekmesi: bu sitenin siparişleri toplu ekranda çekilsin mi? */
export async function setSiteOrdersEnabled(channelId: string, enabled: boolean): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  await setChannelSettings(tid, channelId, { orders: { enabled } });
  return { ok: true };
}

/** Site detayı: bu WooCommerce sitesinde kurulu SEO eklentisi (yayında meta bu eklentiye yazılır). */
export async function setSiteSeoPlugin(channelId: string, plugin: "rankmath" | "seopress" | "pivomart" | "none"): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  await setChannelSettings(tid, channelId, { seo: { plugin } });
  return { ok: true };
}

/** Site detayı > Ayarlar: PivoSEO Companion durumu + pivoxml'in yazmaya devam edeceği alanlar. refresh=true → siteyi şimdi yoklar. */
export async function getSitePivoseoStatus(channelId: string, refresh = false): Promise<{ ok: boolean; detected?: boolean | null; checkedAt?: string | null; fields?: string[]; restricted?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const allowed = await pivoseoAllowedFields(tid, channelId, { refresh });
  const p = (await getChannel(tid, channelId))?.settings?.pivoseo;
  // Gösterilecek seçim: kayıtlı liste; yoksa eski allowContent=false → ticari alanlar; yoksa hepsi (varsayılan).
  const fields = Array.isArray(p?.fields) ? p.fields : p?.allowContent === false ? PIVOSEO_SAFE_FIELDS : PIVOSEO_ALL_FIELDS;
  return { ok: true, detected: p?.detected ?? null, checkedAt: p?.checkedAt ?? null, fields, restricted: allowed != null };
}

/** PivoSEO kuruluyken pivoxml'in mevcut ürünlerde güncellemeye devam edeceği alanları kaydeder (seçilmeyenler PivoSEO'nun). */
export async function setSitePivoseoFields(channelId: string, fields: string[]): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Kanal bulunamadı." };
  const clean = PIVOSEO_ALL_FIELDS.filter((f) => Array.isArray(fields) && fields.includes(f));
  // allowContent: eski tek-anahtar ayarı alan listesiyle değiştirildi → temizle (tanımsız).
  await setChannelSettings(tid, channelId, { pivoseo: { fields: clean, allowContent: undefined } });
  forgetPivoseo(tid, channelId);
  return { ok: true };
}

/** Site detayı > Ayarlar: fiyat/stok senkron performansı. batchSize = /products/batch başına ürün (1-100);
 *  maxPerMin = dakikada gönderilecek en fazla ürün (0 = sınırsız) — zorlanan siteyi korumak için throttle. */
export async function setSiteSyncConfig(channelId: string, batchSize: number, maxPerMin: number): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Kanal bulunamadı." };
  const bs = Math.min(100, Math.max(1, Math.floor(Number(batchSize) || 100)));
  const mpm = Math.max(0, Math.floor(Number(maxPerMin) || 0));
  await setChannelSettings(tid, channelId, { sync: { batchSize: bs, maxPerMin: mpm } });
  return { ok: true };
}

/** Site detayı: bu kanalda senkron BEKLEYEN ürün sayısı + kaba tahmini süre (drain 5 dk'da ≤400 işler).
 *  "Fiyatım ne zaman canlı olacak" görünürlüğü. Anında göndermek için feed resync / force-sync kullanılır. */
export async function getChannelSyncBacklog(channelId: string): Promise<{ pending: number; etaMin: number } | null> {
  const tid = await currentTenantId();
  if (!tid || !channelId) return null;
  const pending = await countChannelPendingSync(tid, channelId);
  const etaMin = pending > 0 ? Math.ceil(pending / 400) * 5 : 0; // drain: 5 dk'da bir ≤400
  return { pending, etaMin };
}

/** Site detayı: kullanıcı SİTEDEN manuel silinen ürünlerin PivoXML'deki BAYAT yayın kayıtlarını temizler.
 *  Sitedeki GERÇEK ürün id'lerini çeker → PivoXML yayınlarından sitede OLMAYANLARı düşürür (İşlem Bekleyenler'e
 *  döner). Woo'dan HİÇBİR ŞEY SİLMEZ (yalnız okur). 0-OKUMA GUARD: site 0 ürün/okuma hatası verirse HİÇBİR kayıt
 *  silinmez (katalog-silme önlemi). Gerçekten duran ürünler öksüz kalmaz. */
export async function cleanupDeletedFromChannel(channelId: string): Promise<{ ok: boolean; siteHas?: number; dropped?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type !== "woocommerce") return { ok: false, error: "Yalnız WooCommerce sitelerinde kullanılır." };
  // Sitedeki TÜM ürün id'lerini TAM oku. KRİTİK: eksik okuma (sayfa hatası / cap aşımı) → İPTAL. Aksi halde
  // okunamayan sayfadaki GERÇEK ürünlerin kaydı yanlışlıkla düşerdi. Yalnız TAM+başarılı okumada devam edilir.
  const siteIds: number[] = [];
  let complete = false;
  for (let p = 1; p <= 3000; p++) {
    const res = await wooRequest(c, `/products?per_page=100&status=any&_fields=id&page=${p}`);
    if (!res.ok) return { ok: false, error: `Site ürünleri okunurken hata (sayfa ${p}, HTTP ${res.status}) — eksik veriyle kayıt silmemek için İPTAL edildi.` };
    const arr = (await res.json().catch(() => null)) as { id?: number }[] | null;
    if (!Array.isArray(arr)) return { ok: false, error: "Site yanıtı beklenmedik (ürün listesi değil) — İPTAL." };
    for (const x of arr) if (x.id) siteIds.push(Number(x.id));
    if (arr.length < 100) { complete = true; break; }
  }
  if (!complete) return { ok: false, error: "Site ürün listesi tam okunamadı (çok büyük / sayfa sınırı) — güvenlik için İPTAL." };
  // 0-OKUMA GUARD: site hiç ürün döndürmediyse (erişim/WAF hatası olabilir) → HİÇBİR yayını düşürme.
  if (siteIds.length === 0) return { ok: false, error: "Site 0 ürün döndürdü — erişim sorunu olabilir; güvenlik için HİÇBİR kayıt silinmedi. Site gerçekten tamamen boşsa 'Tüm Yayınları Yeniden Gönder' (force-sync) ile temizleyin." };
  const r = await cleanupChannelDeletedPublications(tid, channelId, siteIds);
  return { ok: true, siteHas: siteIds.length, dropped: r.dropped };
}

/** Site detayı: bu sitede Velocity Storefront eklentisi kurulu mu tespit et + sonucu kanala kaydet.
 *  Adet-paketi + tasarım/marka-kiti özellikleri yalnız eklenti varsa açılır. /status public'tir. */
export async function detectVelocityPlugin(channelId: string): Promise<{ ok: boolean; status?: VstStatus; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Kanal bulunamadı." };
  const status = await getVstStatus(c);
  await setChannelSettings(tid, channelId, {
    velocityPlugin: {
      installed: status.installed,
      version: status.version,
      wcActive: status.wcActive,
      elementor: status.elementor,
      theme: status.theme,
      checkedAt: new Date().toISOString(),
    },
  });
  return { ok: true, status };
}

/** Adet-paketi görünüm ayarını beyaz-liste + HEX doğrulamasıyla temizle (renk boşsa = varsayılan). */
function cleanBundleStyle(b: Partial<BundleStyle> | undefined): BundleStyle {
  const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v.trim()) ? v.trim() : "");
  const flag = (v: unknown) => v !== false; // gönderilmeyen/true = açık (geri uyumlu)
  const px = (v: unknown, def: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(200, n)) : def; };
  const src = b ?? {};
  const align = src.headingAlign === "left" || src.headingAlign === "right" ? src.headingAlign : "center";
  return {
    showUnit: flag(src.showUnit), showSave: flag(src.showSave), showPct: flag(src.showPct),
    showCompare: flag(src.showCompare), showBadge: flag(src.showBadge),
    cardBg: hex(src.cardBg), cardBorder: hex(src.cardBorder), selBg: hex(src.selBg), selBorder: hex(src.selBorder),
    heading: hex(src.heading), qty: hex(src.qty), price: hex(src.price), unit: hex(src.unit), save: hex(src.save),
    compare: hex(src.compare), badgeBg: hex(src.badgeBg), badgeText: hex(src.badgeText), pctBg: hex(src.pctBg), pctText: hex(src.pctText),
    headingAlign: align,
    marginTop: px(src.marginTop, 18), marginRight: px(src.marginRight, 0), marginBottom: px(src.marginBottom, 18), marginLeft: px(src.marginLeft, 0),
    padTop: px(src.padTop, 14), padRight: px(src.padRight, 16), padBottom: px(src.padBottom, 14), padLeft: px(src.padLeft, 16),
  };
}

/** Yetkili Satıcı kartı görünüm ayarını (site-bazlı) beyaz-liste + kırpma ile temizle. */
function cleanAuthSellerStyle(a: Partial<AuthSellerStyle> | undefined): AuthSellerStyle {
  const flag = (v: unknown) => v !== false; // gönderilmeyen/true = açık (geri uyumlu)
  const txt = (v: unknown) => (typeof v === "string" ? v.slice(0, 160) : "");
  const src = a ?? {};
  return { show: flag(src.show), auto: flag(src.auto), showDoc: flag(src.showDoc), heading: txt(src.heading), docLabel: txt(src.docLabel) };
}

/** WhatsApp Destek ayarını temizle (numara yalnız rakam/+/boşluk; metinler kırpılır). */
function cleanWhatsapp(w: Partial<WhatsappCfg> | undefined): WhatsappCfg {
  const src = w ?? {};
  const txt = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  return {
    enabled: !!src.enabled,
    float: src.float !== false,
    card: src.card !== false,
    number: (typeof src.number === "string" ? src.number.replace(/[^0-9+ ]/g, "") : "").slice(0, 24),
    message: txt(src.message, 200),
    label: txt(src.label, 60),
    cardHeading: txt(src.cardHeading, 80),
    cardText: txt(src.cardText, 400),
  };
}

/** Tasarım tab'ı: taze plugin tespiti + kayıtlı marka kiti + adet-paketi + yetkili satıcı + WhatsApp. */
export async function getDesignInfo(channelId: string): Promise<{ ok: boolean; plugin?: VstStatus; appPassword?: boolean; brandKit?: BrandKit; bundle?: BundleStyle; authSeller?: AuthSellerStyle; whatsapp?: WhatsappCfg; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Kanal bulunamadı." };
  const c = await cred(channelId);
  const status: VstStatus = c ? await getVstStatus(c) : { installed: false };
  await setChannelSettings(tid, channelId, {
    velocityPlugin: { installed: status.installed, version: status.version, wcActive: status.wcActive, elementor: status.elementor, theme: status.theme, checkedAt: new Date().toISOString() },
  });
  const design = (ch.settings?.design as { bundle?: Partial<BundleStyle>; authSeller?: Partial<AuthSellerStyle>; whatsapp?: Partial<WhatsappCfg> } | undefined) ?? undefined;
  const bundle = design?.bundle ? cleanBundleStyle(design.bundle) : DEFAULT_BUNDLE_STYLE;
  const authSeller = design?.authSeller ? cleanAuthSellerStyle(design.authSeller) : DEFAULT_AUTH_SELLER_STYLE;
  const whatsapp = design?.whatsapp ? cleanWhatsapp(design.whatsapp) : DEFAULT_WHATSAPP;
  // Tasarım push'u + uzaktan güncelleme velocity/v1 uçlarını kullanır → yalnız App Password'lü bağlantıda çalışır.
  return { ok: true, plugin: status, appPassword: c?.authMethod === "app_password", brandKit: ch.settings?.brandKit ?? {}, bundle, authSeller, whatsapp };
}

/** Marka kitini (+ opsiyonel adet-paketi + yetkili satıcı + WhatsApp) kaydet + plugin'e (velocity/v1/settings) push et. */
export async function saveBrandKit(channelId: string, kit: BrandKit, bundle?: BundleStyle, authSeller?: AuthSellerStyle, whatsapp?: WhatsappCfg): Promise<{ ok: boolean; pushed?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const clip = (v?: string) => (v ? String(v).slice(0, 9) : undefined);
  const clean: BrandKit = {
    kitId: kit.kitId ? String(kit.kitId).slice(0, 40) : undefined,
    template: kit.template ? String(kit.template).slice(0, 40) : undefined,
    accent: clip(kit.accent), primary: clip(kit.primary), bg: clip(kit.bg), text: clip(kit.text),
    headingFont: kit.headingFont && /^[A-Za-z0-9 \-]{2,60}$/.test(kit.headingFont) ? kit.headingFont : undefined,
    bodyFont: kit.bodyFont && /^[A-Za-z0-9 \-]{2,60}$/.test(kit.bodyFont) ? kit.bodyFont : undefined,
  };
  const cleanBundle = bundle ? cleanBundleStyle(bundle) : undefined;
  const cleanAuth = authSeller ? cleanAuthSellerStyle(authSeller) : undefined;
  const cleanWa = whatsapp ? cleanWhatsapp(whatsapp) : undefined;
  const ch = await getChannel(tid, channelId);
  const curDesign = (ch?.settings?.design as Record<string, unknown>) ?? {};
  const nextDesign = (cleanBundle || cleanAuth || cleanWa)
    ? { ...curDesign, ...(cleanBundle ? { bundle: cleanBundle } : {}), ...(cleanAuth ? { authSeller: cleanAuth } : {}), ...(cleanWa ? { whatsapp: cleanWa } : {}) }
    : undefined;
  // TEK KAYNAK: Mağaza Kurucu ile kurulmuş sitede kayıtlı planın renk/fontu da güncellenir → "Sihirbazda düzenle" /
  // "yeniden uygula" Tasarım sekmesindeki değişikliği geri ezmez.
  const resolved = resolveKitColors(clean);
  const bpSaved = ch?.settings?.storeBlueprint as { design?: Record<string, unknown> } | undefined;
  const nextBlueprint = bpSaved?.design
    ? { ...bpSaved, design: { ...bpSaved.design, ...resolved, ...(clean.headingFont ? { headingFont: clean.headingFont } : {}), ...(clean.bodyFont ? { bodyFont: clean.bodyFont } : {}) } }
    : undefined;
  await setChannelSettings(tid, channelId, {
    brandKit: clean,
    ...(nextDesign ? { design: nextDesign } : {}),
    ...(nextBlueprint ? { storeBlueprint: nextBlueprint } : {}),
  });
  let pushed = false;
  const c = await cred(channelId);
  if (c) {
    // Kargo firmaları + takip-URL şablonlarını da senkronla → WP-admin sipariş ekranı takip URL'ini şablondan türetir (elle yazılmaz).
    // Şablon boşsa firma adına göre HAZIR TR şablonu kullan (kullanıcı Araçlar>Kargolar'dan güncelleyebilir).
    // catch(()=>[]): en-iyi-çaba; marka kiti zaten kaydedildi, kargo çekimi patlarsa save'i düşürme.
    const carriers = (await listShippingCarriers(tid).catch(() => [])).filter((k) => k.active).map((k) => ({ name: k.name, template: (k.trackingUrlTemplate ?? "").trim() || presetTrackingTemplate(k.name) }));
    try {
      const r = await vstRequest(c, "/settings", {
        method: "POST",
        body: JSON.stringify({
          brand_kit: { ...resolved, ...(clean.headingFont ? { heading_font: clean.headingFont } : {}), ...(clean.bodyFont ? { body_font: clean.bodyFont } : {}) },
          carriers,
          ...(cleanBundle ? { bundle_style: cleanBundle } : {}),
          ...(cleanAuth ? { authorized_seller: { enabled: cleanAuth.show, auto: cleanAuth.auto, show_doc: cleanAuth.showDoc, heading: cleanAuth.heading, doc_label: cleanAuth.docLabel } } : {}),
          ...(cleanWa ? { whatsapp: cleanWa } : {}),
        }),
      });
      pushed = r.ok;
    } catch { pushed = false; }
  }
  return { ok: true, pushed };
}

/**
 * Velocity eklentisini (+ temayı) UZAKTAN en son sürüme güncelle — tek tuş.
 * Eklentinin kendi `/self-update` REST rotasını çağırır (pivoxml'den zip çeker, atomik takas).
 * ÖN KOŞUL: eklenti ZATEN kurulu (≥0.47.0) + pivoxml adresi public https (zip URL'i üretilebilmeli).
 * Eklenti HİÇ kurulu değilse uzaktan kurulamaz (WP çekirdeği harici zip'i REST ile kurmaz) → manuel yükleme.
 */
export async function selfUpdatePluginAction(channelId: string): Promise<{ ok: boolean; plugin?: string; theme?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const pluginZip = velocityPluginZipUrl();
  const themeZip = velocityThemeZipUrl();
  if (!pluginZip && !themeZip) return { ok: false, error: "Güncelleme paketi üretilemedi — pivoxml adresi https değil (lokal/http'de uzaktan güncelleme yapılamaz)." };
  const c = await cred(channelId);
  if (!c) return { ok: false, error: "Site kimliği yok (Application Password gerekli)." };
  // PivoAffiliate sitesi: eklenti + PivoAffiliate teması (iki adımlı; Mağaza Kurucu ile aynı yol). Baştan kurulum GEREKMEZ.
  const pre = await getVstStatus(c).catch(() => null);
  if (pre?.theme === PIVOAFFILIATE_THEME_SLUG || pre?.pivoaffiliate?.active) {
    const r = await ensureSiteLatest(channelId);
    if (!r.ok) return { ok: false, error: r.error ?? "Güncellenemedi." };
    const status = await getVstStatus(c).catch(() => null);
    if (status) await setChannelSettings(tid, channelId, { velocityPlugin: { installed: status.installed, version: status.version, wcActive: status.wcActive, elementor: status.elementor, theme: status.theme, checkedAt: new Date().toISOString() } });
    return { ok: true, plugin: status?.version ?? r.plugin, theme: r.theme };
  }
  try {
    const r = await vstRequest(c, "/self-update", {
      method: "POST",
      body: JSON.stringify({
        ...(pluginZip ? { plugin_zip: pluginZip, plugin_version: VELOCITY_PLUGIN_VERSION, plugin_sha256: (await publicZipSha256(`velocity-storefront-${VELOCITY_PLUGIN_VERSION}.zip`)) ?? undefined } : {}),
        ...(themeZip ? { theme_zip: themeZip, theme_version: VELOCITY_THEME_VERSION, theme_sha256: (await publicZipSha256(`velocity-theme-${VELOCITY_THEME_VERSION}.zip`)) ?? undefined } : {}),
      }),
    });
    if (r.status === 404) return { ok: false, error: "Bu sitedeki eklenti sürümü uzaktan güncellemeyi desteklemiyor (≥0.47.0 gerekir) — bir kez manuel yükleyin." };
    if (!r.ok) return { ok: false, error: `Güncelleme başarısız (HTTP ${r.status}).` };
    const data = (await r.json().catch(() => ({}))) as { ok?: boolean; errors?: Record<string, string>; results?: Record<string, { version?: string; error?: string }> };
    if (data.ok === false) {
      const parts = Object.entries(data.errors ?? {}).map(([k, v]) => `${k}: ${v}`);
      return { ok: false, error: parts.length ? parts.join(" · ") : "Güncelleme uygulanamadı." };
    }
    // Güncel sürüm (0.51.2+) purge_all → X-LiteSpeed-Purge:* başlığı → sunucu LSCache dahil TÜM cache temizlenir.
    try { await vstRequest(c, "/purge", { method: "POST", body: "{}" }); } catch { /* eklenti /purge yoksa atla */ }
    // Taze durum kaydı (buton/rozet güncel sürümü göstersin).
    const status = await getVstStatus(c);
    await setChannelSettings(tid, channelId, {
      velocityPlugin: { installed: status.installed, version: status.version, wcActive: status.wcActive, elementor: status.elementor, theme: status.theme, checkedAt: new Date().toISOString() },
    });
    return { ok: true, plugin: data.results?.plugin?.version ?? VELOCITY_PLUGIN_VERSION, theme: data.results?.theme?.version ?? VELOCITY_THEME_VERSION };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı." };
  }
}

/** Gerçek-zamanlı sipariş webhook'u: URL + gizli anahtar (yoksa üretir). Woo panelinde ayarlanır. */
export async function getWebhookInfoAction(channelId: string): Promise<{ ok: true; url: string; secret: string } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Kanal bulunamadı." };
  let secret = ch.settings?.webhookSecret;
  if (!secret) { secret = randomBytes(24).toString("base64url"); await setChannelSettings(tid, channelId, { webhookSecret: secret }); }
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "";
  return { ok: true, url: `${base}/api/webhooks/woo/${channelId}`, secret };
}

/** Gizli anahtarı yeniler (eski Woo webhook'u artık doğrulanamaz — kullanıcı Woo'da güncellemeli). */
export async function regenWebhookSecretAction(channelId: string): Promise<{ ok: true; secret: string } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const secret = randomBytes(24).toString("base64url");
  await setChannelSettings(tid, channelId, { webhookSecret: secret });
  return { ok: true, secret };
}
