// Sipariş senkronu (worker-güvenli): kanal sağlayıcısından (Woo REST / pazaryeri adaptörü)
// siparişleri çeker, normalize eder, maliyet/kâr'ı senkron anındaki kart verisinden hesaplar
// ve havuza upsert eder. Hem "Şimdi Senkronla" server action'ı hem worker cron'u çağırır.
// DİKKAT: worker tsx "@/" alias'ını çözmez → yalnız relative + @velocity/db import kullan.
import {
  getChannelCredentials, listOrderSyncChannels, upsertOrders,
  listChannelWooToMsc, listMscsByIdsOrSkus, findMscBySkuOrBarcode, reconcileFeedMatch,
  findCommissionRate, createNotification,
  type ChannelCredentials, type MscRow, type OrderUpsertInput, type OrderSourceKind, type InsertedOrder,
} from "@velocity/db";
import { fetchWooOrderRecords } from "./woo-orders";
import { wooOrderDateString } from "./order-date";
import { getMarketplaceAdapter } from "../marketplace/registry";
import { computeMscPricing, type MarginType } from "../msc/pricing";
import { computeDesi } from "../shipping/desi";
import { wooLineExcelAttribution, wooToOrder, mpToOrder, type WooOrderInput, type NormalizedOrder } from "./normalize";
import { parseWooPersonalization } from "../personalization/schema";
import { runAutomationsForNewOrders, type AutomationEntry } from "./run-automations";
import { dateWindows } from "./dateWindows";

const num = (v: string | null | undefined): number => parseFloat(v ?? "") || 0;
/** MSC kartından KDV-hariç net TRY birim maliyet. */
function unitCostOf(m: MscRow): number {
  return computeMscPricing({
    listPrice: num(m.listPrice), fxRate: num(m.fxRate) || 1,
    discounts: [m.discount1, m.discount2, m.discount3, m.discount4, m.discount5].map(num),
    supplierMargin: num(m.supplierMargin), marginValue: num(m.marginValue),
    marginType: m.marginType as MarginType, vatRate: num(m.vatRate), extraShipping: num(m.extraShipping),
  }).netCostTRY;
}
/** MSC kartının ücretlendirilebilir desi'si (hacimsel vs ağırlık büyüğü). */
function mscDesi(m: MscRow): number {
  return computeDesi(num(m.en), num(m.boy), num(m.yukseklik), num(m.weight)).chargeable;
}

/** Woo meta_data'dan TCKN/VKN best-effort çıkarımı (TR e-fatura eklentileri farklı anahtar kullanır). */
function wooTaxId(o: Record<string, unknown>): string | null {
  const meta = (o.meta_data as { key?: string; value?: unknown }[] | undefined) ?? [];
  const hit = meta.find((m) => /tckn|vkn|tax_number|vergi|identity/i.test(m.key ?? ""));
  const v = hit?.value;
  return v == null || v === "" ? null : String(v).trim();
}

/** Woo Order Attribution (menşe/trafik kaynağı) — _wc_order_attribution_* meta'sından. Yoksa null. */
function wooAttribution(o: Record<string, unknown>): { t: string; s: string; m: string } | null {
  const meta = (o.meta_data as { key?: string; value?: unknown }[] | undefined) ?? [];
  const get = (k: string) => { const h = meta.find((mm) => mm.key === k); return h?.value != null ? String(h.value).trim() : ""; };
  const t = get("_wc_order_attribution_source_type");
  const s = get("_wc_order_attribution_utm_source");
  const m = get("_wc_order_attribution_utm_medium");
  return t || s || m ? { t, s, m } : null;
}

/** Woo REST sipariş nesnesi → havuz girdisi (periyodik senkron + webhook ortak). */
export function parseWooOrder(o: Record<string, unknown>): WooOrderInput {
  const b = o.billing as { first_name?: string; last_name?: string; email?: string; phone?: string } | undefined;
  const li = Array.isArray(o.line_items) ? (o.line_items as Record<string, unknown>[]) : [];
  return {
    id: Number(o.id), number: String(o.number ?? o.id), status: String(o.status ?? ""),
    total: String(o.total ?? ""), currency: String(o.currency ?? "TRY"),
    customer: `${b?.first_name ?? ""} ${b?.last_name ?? ""}`.trim() || "—",
    email: String(b?.email ?? ""), date: wooOrderDateString(o),
    phone: b?.phone ?? null, taxId: wooTaxId(o), attribution: wooAttribution(o),
    shippingTotal: o.shipping_total == null ? null : (parseFloat(String(o.shipping_total)) || 0) + (parseFloat(String(o.shipping_tax ?? "0")) || 0),
    items: li.map((l) => ({
      ...wooLineExcelAttribution(l),
      productId: Number(l.product_id ?? 0) || 0, variationId: Number(l.variation_id ?? 0) || 0, sku: String(l.sku ?? "").trim(),
      qty: Number(l.quantity ?? 0) || 0, total: parseFloat(String(l.total ?? "0")) || 0,
      ...(() => { const pz = parseWooPersonalization(l); return pz.length ? { pz } : {}; })(),
    })),
  };
}

const SRC_LABEL: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const money = (v: number | null) => `₺${(v ?? 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Yeni siparişler için bildirim: tek/az ise satır satır, çok ise özet (spam önleme). Best-effort. */
async function notifyNewOrders(tenantId: string, inserted: InsertedOrder[]): Promise<void> {
  if (!inserted.length) return;
  try {
    if (inserted.length <= 5) {
      for (const o of inserted) await createNotification(tenantId, {
        userId: null, level: "success", source: "system", link: "/channels/orders",
        title: `Yeni sipariş — ${SRC_LABEL[o.source] ?? o.source}`,
        body: `#${o.orderNumber ?? o.externalOrderNo} · ${money(o.totalAmount)}`,
      });
    } else {
      await createNotification(tenantId, {
        userId: null, level: "info", source: "system", link: "/channels/orders",
        title: `${inserted.length} yeni sipariş`, body: `Havuza ${inserted.length} yeni sipariş düştü.`,
      });
    }
  } catch { /* bildirim hatası senkronu bozmaz */ }
}

/** Eklenen siparişleri (externalOrderNo eşleşmesi) upsert girdileriyle otomasyon motoruna geçirir. */
function automationEntries(inserted: InsertedOrder[], upserts: OrderUpsertInput[]): AutomationEntry[] {
  if (!inserted.length) return [];
  const byNo = new Map(upserts.map((u) => [u.externalOrderNo, u]));
  const entries: AutomationEntry[] = [];
  for (const ins of inserted) {
    const u = byNo.get(ins.externalOrderNo);
    if (u) entries.push({ orderId: ins.id, upsert: u });
  }
  return entries;
}

/** Verilen Woo siparişlerini maliyetlendirip havuza upsert eder + yeni siparişler için bildirim (webhook). */
export async function ingestWooOrders(tenantId: string, channelId: string, wooOrders: WooOrderInput[]): Promise<number> {
  if (!wooOrders.length) return 0;
  const normalized = wooOrders.map(wooToOrder);
  await applyWooCosts(tenantId, channelId, normalized);
  await applyPoolCosts(tenantId, normalized);
  const upserts = normalized.map((o) => toUpsert(o, channelId));
  const r = await upsertOrders(tenantId, upserts);
  await notifyNewOrders(tenantId, r.inserted);
  await runAutomationsForNewOrders(tenantId, automationEntries(r.inserted, upserts));
  return r.count;
}

/** Woo siparişlerinin kalemlerine kart-tabanlı birim maliyet yazar (woo ürün-id → MSC; SKU yedek). */
async function applyWooCosts(tenantId: string, channelId: string, orders: NormalizedOrder[]): Promise<void> {
  const productIds = [...new Set(orders.flatMap((o) => o.items.flatMap((i) => [i.externalProductId, i.externalVariationId]).filter((x): x is number => !!x)))];
  const skus = [...new Set(orders.flatMap((o) => o.items.map((i) => i.sku).filter((x): x is string => !!x)))];
  if (!productIds.length && !skus.length) return;
  const wooToMsc = await listChannelWooToMsc(tenantId, channelId);
  const wanted = new Set(productIds);
  const rel = wooToMsc.filter((m) => wanted.has(m.wooId));
  const mscs = await listMscsByIdsOrSkus(tenantId, rel.map((m) => m.mscId), skus);
  const infoByMscId = new Map(mscs.map((m) => [m.id, { cost: unitCostOf(m), vat: num(m.vatRate), desi: mscDesi(m), mscId: m.id }]));
  type Info = { cost: number; vat: number; desi: number; mscId: string };
  const byWoo = new Map<number, Info>();
  for (const m of rel) { const info = infoByMscId.get(m.mscId); if (info) byWoo.set(m.wooId, info); }
  const bySku = new Map<string, Info>();
  for (const m of mscs) { if (m.sku) bySku.set(m.sku, infoByMscId.get(m.id)!); }
  for (const o of orders) {
    for (const it of o.items) {
      // Önce varyasyon (renk kartı, 0209), sonra ürün (devralınmış varyasyonlu ürün ana ürüne bağlı olabilir), sonra SKU.
      const hit = (it.externalVariationId && byWoo.get(it.externalVariationId)) || (it.externalProductId && byWoo.get(it.externalProductId)) || (it.sku && bySku.get(it.sku)) || null;
      if (hit) { it.unitCost = hit.cost; it.mscId = hit.mscId; it.vatRate = hit.vat; it.desi = hit.desi; it.costSource = "msc"; }
    }
  }
}

/** Pazaryeri siparişlerinin kalemlerine barkod-tabanlı maliyet + KOMİSYON oranı + desi yazar. */
async function applyMpCosts(tenantId: string, orders: NormalizedOrder[], channelType: string): Promise<void> {
  const barcodes = [...new Set(orders.flatMap((o) => o.items.map((i) => i.barcode).filter((x): x is string => !!x)))];
  if (!barcodes.length) return;
  const mscIdByBarcode = new Map<string, string>();
  for (const bc of barcodes) {
    const hit = await findMscBySkuOrBarcode(tenantId, null, bc);
    if (hit) mscIdByBarcode.set(bc, hit.id);
  }
  const ids = [...new Set([...mscIdByBarcode.values()])];
  if (!ids.length) return;
  const mscs = await listMscsByIdsOrSkus(tenantId, ids, []);
  // Komisyon oranını kategori bazında (kanal tipine göre) bir kez çöz.
  const cats = [...new Set(mscs.map((m) => (m.category ?? "").trim()).filter(Boolean))];
  const rateByCat = new Map<string, number | null>();
  for (const c of cats) rateByCat.set(c, await findCommissionRate(tenantId, c, channelType));
  const infoByMscId = new Map(mscs.map((m) => [m.id, { cost: unitCostOf(m), vat: num(m.vatRate), desi: mscDesi(m), rate: rateByCat.get((m.category ?? "").trim()) ?? null }]));
  for (const o of orders) {
    for (const it of o.items) {
      const mscId = it.barcode ? mscIdByBarcode.get(it.barcode) : undefined;
      const info = mscId ? infoByMscId.get(mscId) : undefined;
      if (mscId && info) { it.unitCost = info.cost; it.mscId = mscId; it.vatRate = info.vat; it.desi = info.desi; it.commissionRate = info.rate; it.costSource = "msc"; }
    }
  }
}

/** Bekleme havuzu yedeği: MSC eşleşmemiş satırların maliyetini feed ürünleriyle (SKU/barkod) çözer.
 *  reconcileFeedMatch net (KDV-hariç) maliyet döner. Woo satırı zaten KDV-hariç; pazaryeri satırında
 *  KDV oranı bilinmediği için (havuzda vat yok) kâr toUpsert'te null bırakılır (dürüst). */
async function applyPoolCosts(tenantId: string, orders: NormalizedOrder[]): Promise<void> {
  const keys = [...new Set(orders.flatMap((o) => o.items
    .filter((i) => i.unitCost == null)
    .flatMap((i) => [i.sku, i.barcode].filter((x): x is string => !!x))))];
  if (!keys.length) return;
  const match = await reconcileFeedMatch(tenantId, keys);
  for (const o of orders) {
    for (const it of o.items) {
      if (it.unitCost != null) continue;
      const hit = (it.sku && match[it.sku]) || (it.barcode && match[it.barcode]) || null;
      if (hit && hit.costTry != null) { it.unitCost = hit.costTry; it.costSource = "pool"; }
    }
  }
}

/** Normalleştirilmiş siparişi upsert girdisine çevirir + KDV-HARİÇ satır kârı hesaplar.
 *  Kâr = Σ (KDV-hariç satış − net maliyet) × adet. Woo satır fiyatı zaten KDV-hariç;
 *  pazaryeri fiyatı KDV-dahil → eşleşen kartın vatRate'iyle arındırılır. profitTotal yalnız
 *  TÜM kalemler eşleştiğinde ve para birimi TRY iken güvenilir; aksi halde null (eksik/karışık). */
function toUpsert(o: NormalizedOrder, channelId: string): OrderUpsertInput {
  const isMp = o.source !== "woocommerce"; // pazaryeri fiyatları KDV-dahil
  const isTry = (o.currency || "TRY") === "TRY";
  let costTotal = 0; let profitTotal = 0; let allMatched = true; let usedPool = false;
  const items = o.items.map((it) => {
    // Pazaryeri: KDV-dahil → hariç (kartın vatRate'i). Woo: zaten hariç.
    const saleExVatUnit = isMp && it.vatRate != null ? it.unitPrice / (1 + it.vatRate / 100) : it.unitPrice;
    // Pazaryeri satırında vatRate bilinmiyorsa KDV-hariç satış çıkarılamaz → kâr null (dürüst).
    const canProfit = it.unitCost != null && isTry && (!isMp || it.vatRate != null);
    const lineProfit = canProfit ? (saleExVatUnit - it.unitCost!) * it.quantity : null;
    if (it.unitCost != null) costTotal += it.unitCost * it.quantity; else allMatched = false;
    if (lineProfit == null) allMatched = false;
    if (lineProfit != null) profitTotal += lineProfit;
    if (it.costSource === "pool") usedPool = true;
    return {
      productName: it.productName, sku: it.sku, barcode: it.barcode, quantity: it.quantity,
      excelOfferId: it.excelOfferId, excelOfferRevision: it.excelOfferRevision,
      unitPrice: it.unitPrice, mscId: it.mscId, unitCost: it.unitCost, lineProfit, externalProductId: it.externalProductId, externalStockCode: it.externalStockCode,
    };
  });
  // Pazaryeri komisyonu: oran × KDV-DAHİL satır tutarı (pazaryeri fiyatı zaten KDV-dahil). Woo'da yok.
  let commissionTotal = 0;
  if (isMp) for (const it of o.items) { if (it.commissionRate) commissionTotal += (it.commissionRate / 100) * it.unitPrice * it.quantity; }
  const cost = o.items.some((it) => it.unitCost != null) ? costTotal : null;
  // totalAmount KULLANILMAZ (KDV + müşteri kargosu içerir). Tam eşleşme + TRY değilse kâr belirsiz.
  const hasProfit = allMatched && isTry && o.items.length > 0;
  // NET kâr = brüt marj − pazaryeri komisyonu. Kargo KARIŞTIRILMAZ (TR'de ücretler çok değişken → tahmin gerçekçi değil).
  const profit = hasProfit ? profitTotal - commissionTotal : null;
  const profitSource = hasProfit ? (usedPool ? "pool" : "msc") : null; // en az bir satır havuzdansa 'pool'
  return {
    source: o.source as OrderSourceKind, channelId, externalOrderNo: o.externalOrderNo,
    orderNumber: o.orderNumber, orderDate: o.orderDate, status: o.status, normalizedStatus: o.normalizedStatus,
    customerName: o.customerName, customerEmail: o.customerEmail, customerPhone: o.customerPhone, customerTaxId: o.customerTaxId,
    currency: o.currency, totalAmount: o.totalAmount, costTotal: cost, profitTotal: profit,
    commissionTotal: hasProfit && isMp ? commissionTotal : null, shippingCost: null, profitSource,
    shippingAddress: null, cargoProvider: o.cargoProvider, cargoTrackingNumber: o.cargoTrackingNumber,
    note: null, raw: o.raw, readOnly: o.readOnly, items,
  };
}

export interface ChannelSyncResult { channelId: string; type: string; ok: boolean; count: number; error?: string }

/** Tek kanalın siparişlerini çeker, maliyetlendirir ve havuza upsert eder. */
export async function syncChannelOrders(tenantId: string, channel: { id: string; type: string }, days = 30): Promise<ChannelSyncResult> {
  const base = { channelId: channel.id, type: channel.type };
  try {
    const c = await getChannelCredentials(tenantId, channel.id);
    if (!c) return { ...base, ok: false, count: 0, error: "Kimlik bulunamadı" };
    const since = new Date(Date.now() - Math.max(1, Math.min(90, days)) * 86_400_000);
    let normalized: NormalizedOrder[];
    if (channel.type === "woocommerce") {
      normalized = (await fetchWooOrderRecords(c, since)).map(parseWooOrder).map(wooToOrder);
      await applyWooCosts(tenantId, channel.id, normalized);
    } else {
      const adapter = getMarketplaceAdapter(channel.type as ChannelCredentials["type"]);
      // SAYFALAMA: eskiden yalnız ilk sayfa (50) çekiliyordu → yoğun mağazada sipariş SESSİZCE
      // kaçıyordu (upsert/bildirim/otomasyon hiç çalışmıyordu). items.length < size olana kadar
      // sonraki sayfalar; MAX_PAGES güvenlik tavanı (2000 sipariş/tur, sonsuz döngüyü engeller).
      // TARİH PARÇALARI: Trendyol aralığı en çok 2 hafta kabul eder (uzununda yalnız ilk 2 haftayı döner) → 14 günlük
      // parçalar, yeniden eskiye. Parça sınırında iki kez gelen paket id ile tekilleştirilir.
      const PAGE_SIZE = 100, MAX_PAGES = 20;
      const items: Awaited<ReturnType<typeof adapter.fetchOrders>>["items"] = [];
      const seen = new Set<string>();
      for (const w of dateWindows(since, new Date())) {
        for (let page = 0; page < MAX_PAGES; page++) {
          const res = await adapter.fetchOrders(c, { startDate: w.start, endDate: w.end, page, size: PAGE_SIZE });
          for (const it of res.items) { const k = it.id || it.orderNumber; if (k && seen.has(k)) continue; if (k) seen.add(k); items.push(it); }
          if (res.items.length < PAGE_SIZE) break;
        }
      }
      normalized = items.map((it) => mpToOrder(channel.type as OrderSourceKind, it));
      await applyMpCosts(tenantId, normalized, channel.type);
    }
    await applyPoolCosts(tenantId, normalized); // MSC eşleşmeyen satırlar için bekleme havuzu yedeği
    if (!normalized.length) return { ...base, ok: true, count: 0 };
    const upserts = normalized.map((o) => toUpsert(o, channel.id));
    const r = await upsertOrders(tenantId, upserts);
    await notifyNewOrders(tenantId, r.inserted); // cron/manuel: yeni siparişler için bildirim (çoksa özet)
    await runAutomationsForNewOrders(tenantId, automationEntries(r.inserted, upserts));
    return { ...base, ok: true, count: r.count };
  } catch (e) {
    return { ...base, ok: false, count: 0, error: (e as Error).message };
  }
}

/** Tenant'ın tüm senkronlanabilir kanallarını (aktif, SmartStore hariç) senkronlar. */
export async function syncTenantOrders(tenantId: string, days = 30): Promise<{ channels: ChannelSyncResult[]; total: number }> {
  const channels = await listOrderSyncChannels(tenantId);
  const results: ChannelSyncResult[] = [];
  for (const ch of channels) results.push(await syncChannelOrders(tenantId, ch, days));
  return { channels: results, total: results.reduce((a, r) => a + r.count, 0) };
}
