"use server";
import { listChannelsPage, getChannelCredentials, listMasterStockCardsPage, type MscRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { isMarketplace, getMarketplaceAdapter } from "@/lib/marketplace/registry";

// ————————————————————————————————————————————————————————————————
// Satış Analizi raporu — aktif kanallardan CANLI sipariş verisi çekilir (DB'de
// saklanmaz), yayınladığımız ürünlerle SKU (Woo) veya barkod (pazaryeri) üzerinden
// eşleştirilir. Dönem: hazır (7/30/90 gün) veya özel tarih aralığı.
// SmartStore siparişlerinde satır kalemleri API'den gelmediği için kapsam dışıdır.
// ————————————————————————————————————————————————————————————————

const MAX_PAGES = 10;            // kanal başına en çok 10×100 = 1000 sipariş
const PER_PAGE = 100;
// İptal/iade/başarısız/taslak siparişler ciroya ve satışa dahil edilmez.
const EXCLUDED = new Set(["cancelled", "refunded", "failed", "trash", "checkout-draft", "pending"]);
const MP_EXCLUDED = new Set(["cancelled", "returned", "unsupplied", "undelivered"]);

export interface SalesChannelOpt { id: string; name: string; kind: "site" | "marketplace"; type: string }

export interface BestSellerRow {
  key: string; sku: string; name: string; units: number; revenue: number;
  profit: number | null; matched: boolean; mscId: string | null; source: "manual" | "feed" | null;
}
export interface StockRow { mscId: string; sku: string; name: string; stock: number; minStock: number }
export interface DailyPoint { date: string; revenue: number; orders: number }
export interface ChannelBreakdown { id: string; name: string; type: string; kind: "site" | "marketplace"; revenue: number; orders: number; units: number }
export interface SourceSplit { source: "manual" | "feed" | "unmatched"; revenue: number; units: number; profit: number | null }

export interface SalesReport {
  currency: string;
  kpis: { revenue: number; orders: number; units: number; aov: number; profit: number | null };
  daily: DailyPoint[];
  bestSellers: BestSellerRow[];
  byChannel: ChannelBreakdown[];
  bySource: SourceSplit[];
  deadStock: StockRow[];
  lowStock: StockRow[];
  channelErrors: { name: string; error: string }[];
  meta: { from: string; to: string; label: string; capped: boolean; channels: number };
}

/** Rapor ekranındaki kanal seçimi için aktif site + pazaryeri kanalları. */
export async function listSalesChannels(): Promise<SalesChannelOpt[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 300 });
  return rows.filter((c) => c.status).map((c) => ({
    id: c.id, name: c.name, type: c.type,
    kind: isMarketplace(c.type) ? "marketplace" : "site",
  }));
}

type WooRawOrder = {
  status?: string; total?: string; currency?: string; date_created?: string;
  line_items?: { sku?: string; name?: string; quantity?: number; total?: string }[];
};

/** Bir Woo kanalından verilen pencerede siparişleri satır kalemleriyle çeker. */
async function fetchWooOrdersWindow(
  cred: NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>,
  afterISO: string, beforeISO: string | null,
): Promise<{ orders: WooRawOrder[]; capped: boolean }> {
  const orders: WooRawOrder[] = [];
  let capped = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const qs = new URLSearchParams({ per_page: String(PER_PAGE), page: String(page), after: afterISO, orderby: "date", order: "desc" });
    if (beforeISO) qs.set("before", beforeISO);
    const res = await wooRequest(cred, `/orders?${qs.toString()}`);
    if (!res.ok) {
      let m = `HTTP ${res.status}`;
      try { const j = await res.json(); if (j?.message) m = String(j.message); } catch { /* json değil */ }
      throw new Error(m);
    }
    const arr = (await res.json()) as WooRawOrder[];
    orders.push(...arr);
    if (arr.length < PER_PAGE) break;
    if (page === MAX_PAGES) capped = true;
  }
  return { orders, capped };
}

const norm = (s: string | undefined | null) => (s ?? "").trim().toLowerCase();
const isManual = (m: MscRow) => !m.feedId && !m.sourceFeedProductId;

export interface SalesReportInput { channelIds: string[]; days?: number; from?: string; to?: string }

function resolveWindow(input: SalesReportInput): { from: Date; to: Date; label: string } {
  if (input.from && input.to) {
    const from = new Date(input.from + "T00:00:00");
    const to = new Date(input.to + "T23:59:59");
    if (!isNaN(from.getTime()) && !isNaN(to.getTime()) && from <= to) {
      return { from, to, label: `${input.from} — ${input.to}` };
    }
  }
  const days = [7, 30, 90, 180, 365].includes(input.days ?? 0) ? input.days! : 30;
  return { from: new Date(Date.now() - days * 86_400_000), to: new Date(), label: `Son ${days} gün` };
}

export async function getSalesReport(input: SalesReportInput): Promise<SalesReport> {
  const tid = await currentTenantId();
  if (!tid) throw new Error("Oturum bulunamadı.");

  const win = resolveWindow(input);
  const afterISO = win.from.toISOString();
  const beforeISO = win.to.toISOString();

  const { rows: allChannels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 300 });
  const selected = allChannels.filter(
    (c) => c.status && (input.channelIds.length === 0 || input.channelIds.includes(c.id)),
  );

  // Yayınlanan ürünler → sku/barkod → {maliyet, ad, stok, kaynak} + ölü/kritik stok kaynağı.
  const { rows: published } = await listMasterStockCardsPage(tid, {
    pageIndex: 0, pageSize: 5000, filters: { sold: "yes" },
  });
  type MetaEntry = { mscId: string; name: string; netCost: number; stock: number; minStock: number; source: "manual" | "feed" };
  const bySku = new Map<string, MetaEntry>();
  const byBarcode = new Map<string, MetaEntry>();
  const stockList: MetaEntry[] = [];
  for (const m of published as MscRow[]) {
    const entry: MetaEntry = {
      mscId: m.id, name: m.name, netCost: mscPricingOf(m).netCostTRY,
      stock: m.stock ?? 0, minStock: m.minStock ?? 0, source: isManual(m) ? "manual" : "feed",
    };
    const sk = norm(m.sku); if (sk) bySku.set(sk, entry);
    const bc = norm(m.barcode); if (bc) byBarcode.set(bc, entry);
    stockList.push(entry);
  }

  const agg = new Map<string, BestSellerRow>();
  const dailyMap = new Map<string, DailyPoint>();
  const soldMscIds = new Set<string>();
  const channelErrors: { name: string; error: string }[] = [];
  const byChannel: ChannelBreakdown[] = [];
  let revenue = 0, orderCount = 0, units = 0, profitTotal = 0, capped = false;
  let currency = "TRY";

  const addLine = (opts: { matched: MetaEntry | undefined; rawSku: string; rawName: string; qty: number; lineTotal: number; cb: ChannelBreakdown }) => {
    const { matched, rawSku, rawName, qty, lineTotal, cb } = opts;
    const key = matched ? `msc:${matched.mscId}` : (norm(rawSku) ? `sku:${norm(rawSku)}` : `nm:${norm(rawName)}`);
    if (matched) soldMscIds.add(matched.mscId);
    units += qty; cb.units += qty;
    const row = agg.get(key) ?? {
      key, sku: rawSku || "", name: matched?.name || rawName || "—",
      units: 0, revenue: 0, profit: matched ? 0 : null,
      matched: !!matched, mscId: matched?.mscId ?? null, source: matched?.source ?? null,
    };
    row.units += qty; row.revenue += lineTotal;
    if (matched) { const p = lineTotal - matched.netCost * qty; row.profit = (row.profit ?? 0) + p; profitTotal += p; }
    agg.set(key, row);
  };

  for (const ch of selected) {
    const cb: ChannelBreakdown = { id: ch.id, name: ch.name, type: ch.type, kind: isMarketplace(ch.type) ? "marketplace" : "site", revenue: 0, orders: 0, units: 0 };
    try {
      const cred = await getChannelCredentials(tid, ch.id);
      if (!cred) { channelErrors.push({ name: ch.name, error: "Kimlik bilgisi bulunamadı." }); byChannel.push(cb); continue; }

      if (ch.type === "woocommerce") {
        const { orders, capped: c } = await fetchWooOrdersWindow(cred, afterISO, beforeISO);
        if (c) capped = true;
        for (const o of orders) {
          if (EXCLUDED.has(String(o.status ?? ""))) continue;
          if (o.currency) currency = o.currency;
          const tot = parseFloat(o.total ?? "0") || 0;
          orderCount += 1; revenue += tot; cb.orders += 1; cb.revenue += tot;
          const day = String(o.date_created ?? "").slice(0, 10);
          if (day) { const d = dailyMap.get(day) ?? { date: day, revenue: 0, orders: 0 }; d.revenue += tot; d.orders += 1; dailyMap.set(day, d); }
          for (const li of o.line_items ?? []) {
            const sk = norm(li.sku);
            addLine({ matched: sk ? bySku.get(sk) : undefined, rawSku: li.sku ?? "", rawName: li.name ?? "", qty: Number(li.quantity ?? 0) || 0, lineTotal: parseFloat(li.total ?? "0") || 0, cb });
          }
        }
      } else if (isMarketplace(ch.type)) {
        const adapter = getMarketplaceAdapter(ch.type);
        // SAYFALAMA: eskiden tek sayfa (size:200, n11 100'e kırpar) → yoğun mağazada CİRO sessizce
        // eksik çıkıyordu. items.length < size olana kadar; MAX_PAGES tavanı capped işaretler.
        const SIZE = 100, MAX_MP_PAGES = 20;
        const items: Awaited<ReturnType<typeof adapter.fetchOrders>>["items"] = [];
        for (let page = 0; page < MAX_MP_PAGES; page++) {
          const res = await adapter.fetchOrders(cred, { startDate: win.from, endDate: win.to, page, size: SIZE });
          items.push(...res.items);
          if (res.items.length < SIZE) break;
          if (page === MAX_MP_PAGES - 1) capped = true;
        }
        for (const o of items) {
          if (MP_EXCLUDED.has(String(o.status ?? ""))) continue;
          if (o.currency) currency = o.currency;
          orderCount += 1; revenue += o.totalPrice; cb.orders += 1; cb.revenue += o.totalPrice;
          const day = o.orderDate ? o.orderDate.toISOString().slice(0, 10) : "";
          if (day) { const d = dailyMap.get(day) ?? { date: day, revenue: 0, orders: 0 }; d.revenue += o.totalPrice; d.orders += 1; dailyMap.set(day, d); }
          for (const li of o.lines) {
            const bc = norm(li.barcode);
            addLine({ matched: bc ? byBarcode.get(bc) : undefined, rawSku: li.barcode ?? "", rawName: li.productName, qty: li.quantity, lineTotal: li.price * li.quantity, cb });
          }
        }
      }
      // smartstore: satır kalemi yok → yalnız listeden atlanır.
    } catch (e) {
      channelErrors.push({ name: ch.name, error: (e as Error).message });
    }
    byChannel.push(cb);
  }

  const bestSellers = [...agg.values()].sort((a, b) => b.units - a.units).slice(0, 100);
  byChannel.sort((a, b) => b.revenue - a.revenue);

  // Kaynak kırılımı (manuel / feed / eşleşmeyen).
  const srcMap = new Map<"manual" | "feed" | "unmatched", SourceSplit>();
  for (const r of agg.values()) {
    const s = r.source ?? "unmatched";
    const cur = srcMap.get(s) ?? { source: s, revenue: 0, units: 0, profit: s === "unmatched" ? null : 0 };
    cur.revenue += r.revenue; cur.units += r.units;
    if (s !== "unmatched") cur.profit = (cur.profit ?? 0) + (r.profit ?? 0);
    srcMap.set(s, cur);
  }
  const bySource = [...srcMap.values()].sort((a, b) => b.revenue - a.revenue);

  // Ölü stok: yayında ama dönem içinde hiç satılmamış + eldeki stok > 0. Kritik: stok ≤ minStok.
  const deadStock: StockRow[] = [];
  const lowStock: StockRow[] = [];
  const seen = new Set<string>();
  for (const m of stockList) {
    if (seen.has(m.mscId)) continue; seen.add(m.mscId);
    const key = m.mscId;
    if (m.stock > 0 && !soldMscIds.has(m.mscId)) deadStock.push({ mscId: m.mscId, sku: key, name: m.name, stock: m.stock, minStock: m.minStock });
    if (m.minStock > 0 && m.stock <= m.minStock) lowStock.push({ mscId: m.mscId, sku: key, name: m.name, stock: m.stock, minStock: m.minStock });
  }
  deadStock.sort((a, b) => b.stock - a.stock);
  lowStock.sort((a, b) => a.stock - b.stock);

  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  return {
    currency,
    kpis: { revenue, orders: orderCount, units, aov: orderCount ? revenue / orderCount : 0, profit: profitTotal },
    daily,
    bestSellers,
    byChannel,
    bySource,
    deadStock: deadStock.slice(0, 200),
    lowStock: lowStock.slice(0, 200),
    channelErrors,
    meta: { from: afterISO.slice(0, 10), to: beforeISO.slice(0, 10), label: win.label, capped, channels: selected.length },
  };
}
