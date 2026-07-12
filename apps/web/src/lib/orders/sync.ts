// Sipariş senkronu (worker-güvenli): kanal sağlayıcısından (Woo REST / pazaryeri adaptörü)
// siparişleri çeker, normalize eder, maliyet/kâr'ı senkron anındaki kart verisinden hesaplar
// ve havuza upsert eder. Hem "Şimdi Senkronla" server action'ı hem worker cron'u çağırır.
// DİKKAT: worker tsx "@/" alias'ını çözmez → yalnız relative + @velocity/db import kullan.
import {
  getChannelCredentials, listOrderSyncChannels, upsertOrders,
  listChannelWooToMsc, listMscsByIdsOrSkus, findMscBySkuOrBarcode,
  type ChannelCredentials, type MscRow, type OrderUpsertInput, type OrderSourceKind,
} from "@velocity/db";
import { wooRequest } from "../woo/client";
import { getMarketplaceAdapter } from "../marketplace/registry";
import { computeMscPricing, type MarginType } from "../msc/pricing";
import { wooToOrder, mpToOrder, type WooOrderInput, type NormalizedOrder } from "./normalize";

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

const WOO_PAGES = 3; // sayfa başına 100 → son penceredeki ≤300 sipariş (upsert güvenli)

/** WooCommerce /orders — son N gün, satır kalemleriyle. */
async function fetchWooOrders(c: ChannelCredentials, since: Date): Promise<WooOrderInput[]> {
  const out: WooOrderInput[] = [];
  const after = since.toISOString();
  for (let page = 1; page <= WOO_PAGES; page++) {
    const res = await wooRequest(c, `/orders?per_page=100&page=${page}&after=${encodeURIComponent(after)}&orderby=date&order=desc`);
    if (!res.ok) break;
    const arr = (await res.json()) as Record<string, unknown>[];
    if (!arr.length) break;
    for (const o of arr) {
      const b = o.billing as { first_name?: string; last_name?: string; email?: string } | undefined;
      const li = Array.isArray(o.line_items) ? (o.line_items as Record<string, unknown>[]) : [];
      out.push({
        id: Number(o.id), number: String(o.number ?? o.id), status: String(o.status ?? ""),
        total: String(o.total ?? ""), currency: String(o.currency ?? "TRY"),
        customer: `${b?.first_name ?? ""} ${b?.last_name ?? ""}`.trim() || "—",
        email: String(b?.email ?? ""), date: String(o.date_created ?? ""),
        items: li.map((l) => ({
          productId: Number(l.product_id ?? 0) || 0, sku: String(l.sku ?? "").trim(),
          qty: Number(l.quantity ?? 0) || 0, total: parseFloat(String(l.total ?? "0")) || 0,
        })),
      });
    }
    if (arr.length < 100) break;
  }
  return out;
}

/** Woo siparişlerinin kalemlerine kart-tabanlı birim maliyet yazar (woo ürün-id → MSC; SKU yedek). */
async function applyWooCosts(tenantId: string, channelId: string, orders: NormalizedOrder[]): Promise<void> {
  const productIds = [...new Set(orders.flatMap((o) => o.items.map((i) => i.externalProductId).filter((x): x is number => !!x)))];
  const skus = [...new Set(orders.flatMap((o) => o.items.map((i) => i.sku).filter((x): x is string => !!x)))];
  if (!productIds.length && !skus.length) return;
  const wooToMsc = await listChannelWooToMsc(tenantId, channelId);
  const wanted = new Set(productIds);
  const rel = wooToMsc.filter((m) => wanted.has(m.wooId));
  const mscs = await listMscsByIdsOrSkus(tenantId, rel.map((m) => m.mscId), skus);
  const costByMscId = new Map(mscs.map((m) => [m.id, unitCostOf(m)]));
  const byWoo = new Map<number, { cost: number; mscId: string }>();
  for (const m of rel) { const c = costByMscId.get(m.mscId); if (c != null) byWoo.set(m.wooId, { cost: c, mscId: m.mscId }); }
  const bySku = new Map<string, { cost: number; mscId: string }>();
  for (const m of mscs) { if (m.sku) bySku.set(m.sku, { cost: unitCostOf(m), mscId: m.id }); }
  for (const o of orders) {
    for (const it of o.items) {
      const hit = (it.externalProductId && byWoo.get(it.externalProductId)) || (it.sku && bySku.get(it.sku)) || null;
      if (hit) { it.unitCost = hit.cost; it.mscId = hit.mscId; }
    }
  }
}

/** Pazaryeri siparişlerinin kalemlerine barkod-tabanlı birim maliyet yazar. */
async function applyMpCosts(tenantId: string, orders: NormalizedOrder[]): Promise<void> {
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
  const costByMscId = new Map(mscs.map((m) => [m.id, unitCostOf(m)]));
  for (const o of orders) {
    for (const it of o.items) {
      const mscId = it.barcode ? mscIdByBarcode.get(it.barcode) : undefined;
      const cost = mscId ? costByMscId.get(mscId) : undefined;
      if (mscId && cost != null) { it.unitCost = cost; it.mscId = mscId; }
    }
  }
}

/** Normalleştirilmiş siparişin kalem maliyetlerinden toplam maliyet/kâr'ı hesaplayıp upsert girdisine çevirir. */
function toUpsert(o: NormalizedOrder, channelId: string): OrderUpsertInput {
  let costTotal = 0; let known = false;
  const items = o.items.map((it) => {
    const unitCost = it.unitCost;
    const lineProfit = unitCost != null ? (it.unitPrice - unitCost) * it.quantity : null;
    if (unitCost != null) { costTotal += unitCost * it.quantity; known = true; }
    return {
      productName: it.productName, sku: it.sku, barcode: it.barcode, quantity: it.quantity,
      unitPrice: it.unitPrice, mscId: it.mscId, unitCost, lineProfit,
    };
  });
  const cost = known ? costTotal : null;
  const profit = cost != null ? o.totalAmount - cost : null;
  return {
    source: o.source as OrderSourceKind, channelId, externalOrderNo: o.externalOrderNo,
    orderNumber: o.orderNumber, orderDate: o.orderDate, status: o.status, normalizedStatus: o.normalizedStatus,
    customerName: o.customerName, customerEmail: o.customerEmail, customerPhone: o.customerPhone,
    currency: o.currency, totalAmount: o.totalAmount, costTotal: cost, profitTotal: profit,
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
      normalized = (await fetchWooOrders(c, since)).map(wooToOrder);
      await applyWooCosts(tenantId, channel.id, normalized);
    } else {
      const adapter = getMarketplaceAdapter(channel.type as ChannelCredentials["type"]);
      const { items } = await adapter.fetchOrders(c, { startDate: since, endDate: new Date(), page: 0, size: 50 });
      normalized = items.map((it) => mpToOrder(channel.type as OrderSourceKind, it));
      await applyMpCosts(tenantId, normalized);
    }
    if (!normalized.length) return { ...base, ok: true, count: 0 };
    const count = await upsertOrders(tenantId, normalized.map((o) => toUpsert(o, channel.id)));
    return { ...base, ok: true, count };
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
