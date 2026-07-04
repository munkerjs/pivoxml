"use server";
import { listChannelsPage, getChannelCredentials, listMasterStockCardsPage, type MscRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";
import { mscPricingOf } from "@/lib/msc/publishCore";

// ————————————————————————————————————————————————————————————————
// Satış Analizi raporu — aktif WooCommerce kanallarından CANLI sipariş verisi
// çekilir (DB'de saklanmıyor), yayınladığımız ürünlerle SKU üzerinden eşleştirilir.
// SmartStore siparişlerinde satır kalemleri (line_items) API'den gelmediği için
// çok-satan/kâr raporu şimdilik yalnız WooCommerce kanallarını kapsar.
// ————————————————————————————————————————————————————————————————

const MAX_PAGES = 10;            // kanal başına en çok 10×100 = 1000 sipariş
const PER_PAGE = 100;
// İptal/iade/başarısız/taslak siparişler ciroya ve satışa dahil edilmez.
const EXCLUDED = new Set(["cancelled", "refunded", "failed", "trash", "checkout-draft", "pending"]);

export interface SalesChannelOpt { id: string; name: string }

export interface BestSellerRow {
  key: string; sku: string; name: string; units: number; revenue: number;
  profit: number | null; matched: boolean; mscId: string | null;
}
export interface StockRow { mscId: string; sku: string; name: string; stock: number; minStock: number }
export interface DailyPoint { date: string; revenue: number; orders: number }

export interface SalesReport {
  currency: string;
  kpis: { revenue: number; orders: number; units: number; aov: number };
  daily: DailyPoint[];
  bestSellers: BestSellerRow[];
  deadStock: StockRow[];
  lowStock: StockRow[];
  channelErrors: { name: string; error: string }[];
  meta: { days: number; capped: boolean; channels: number };
}

/** Rapor ekranındaki site seçimi için aktif WooCommerce kanalları. */
export async function listActiveWooChannels(): Promise<SalesChannelOpt[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200 });
  return rows.filter((c) => c.status && c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name }));
}

type WooRawOrder = {
  status?: string; total?: string; currency?: string; date_created?: string;
  line_items?: { sku?: string; name?: string; quantity?: number; total?: string }[];
};

/** Bir Woo kanalından, verilen tarihten sonraki siparişleri satır kalemleriyle çeker. */
async function fetchWooOrdersWindow(
  cred: NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>,
  afterISO: string,
): Promise<{ orders: WooRawOrder[]; capped: boolean }> {
  const orders: WooRawOrder[] = [];
  let capped = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const qs = new URLSearchParams({ per_page: String(PER_PAGE), page: String(page), after: afterISO, orderby: "date", order: "desc" });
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

export async function getSalesReport(input: { channelIds: string[]; days: number }): Promise<SalesReport> {
  const tid = await currentTenantId();
  if (!tid) throw new Error("Oturum bulunamadı.");

  const days = [7, 30, 90].includes(input.days) ? input.days : 30;
  const afterISO = new Date(Date.now() - days * 86_400_000).toISOString();

  // Seçili aktif Woo kanallarını doğrula.
  const { rows: allChannels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200 });
  const selected = allChannels.filter(
    (c) => c.status && c.type === "woocommerce" && (input.channelIds.length === 0 || input.channelIds.includes(c.id)),
  );

  // Yayınlanan ürünler → sku→{maliyet, ad, stok} haritası + ölü/kritik stok kaynağı.
  const { rows: published } = await listMasterStockCardsPage(tid, {
    pageIndex: 0, pageSize: 5000, filters: { sold: "yes" },
  });
  const bySku = new Map<string, { mscId: string; name: string; netCost: number; stock: number; minStock: number }>();
  for (const m of published as MscRow[]) {
    const key = norm(m.sku);
    if (!key) continue;
    bySku.set(key, {
      mscId: m.id, name: m.name, netCost: mscPricingOf(m).netCostTRY,
      stock: m.stock ?? 0, minStock: m.minStock ?? 0,
    });
  }

  // Kanallardan canlı çekim + toplama.
  const agg = new Map<string, BestSellerRow>();
  const dailyMap = new Map<string, DailyPoint>();
  const soldSkus = new Set<string>();
  const channelErrors: { name: string; error: string }[] = [];
  let revenue = 0, orderCount = 0, units = 0, capped = false;
  let currency = "TRY";

  for (const ch of selected) {
    try {
      const cred = await getChannelCredentials(tid, ch.id);
      if (!cred) { channelErrors.push({ name: ch.name, error: "Kimlik bilgisi bulunamadı." }); continue; }
      const { orders, capped: c } = await fetchWooOrdersWindow(cred, afterISO);
      if (c) capped = true;
      for (const o of orders) {
        if (EXCLUDED.has(String(o.status ?? ""))) continue;
        if (o.currency) currency = o.currency;
        orderCount += 1;
        revenue += parseFloat(o.total ?? "0") || 0;
        const day = String(o.date_created ?? "").slice(0, 10);
        if (day) {
          const d = dailyMap.get(day) ?? { date: day, revenue: 0, orders: 0 };
          d.revenue += parseFloat(o.total ?? "0") || 0; d.orders += 1;
          dailyMap.set(day, d);
        }
        for (const li of o.line_items ?? []) {
          const qty = Number(li.quantity ?? 0) || 0;
          const lineTotal = parseFloat(li.total ?? "0") || 0;
          const skuKey = norm(li.sku);
          const matched = skuKey ? bySku.get(skuKey) : undefined;
          const key = skuKey || `~${norm(li.name)}`;
          if (skuKey) soldSkus.add(skuKey);
          units += qty;
          const row = agg.get(key) ?? {
            key, sku: li.sku ?? "", name: matched?.name || li.name || "—",
            units: 0, revenue: 0, profit: matched ? 0 : null,
            matched: !!matched, mscId: matched?.mscId ?? null,
          };
          row.units += qty;
          row.revenue += lineTotal;
          if (matched) row.profit = (row.profit ?? 0) + (lineTotal - matched.netCost * qty);
          agg.set(key, row);
        }
      }
    } catch (e) {
      channelErrors.push({ name: ch.name, error: (e as Error).message });
    }
  }

  const bestSellers = [...agg.values()].sort((a, b) => b.units - a.units).slice(0, 100);

  // Ölü stok: yayında ama dönem içinde hiç satılmamış + eldeki stok > 0.
  const deadStock: StockRow[] = [];
  const lowStock: StockRow[] = [];
  for (const [key, m] of bySku) {
    if (m.stock > 0 && !soldSkus.has(key)) deadStock.push({ mscId: m.mscId, sku: key, name: m.name, stock: m.stock, minStock: m.minStock });
    if (m.minStock > 0 && m.stock <= m.minStock) lowStock.push({ mscId: m.mscId, sku: key, name: m.name, stock: m.stock, minStock: m.minStock });
  }
  deadStock.sort((a, b) => b.stock - a.stock);
  lowStock.sort((a, b) => a.stock - b.stock);

  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  return {
    currency,
    kpis: { revenue, orders: orderCount, units, aov: orderCount ? revenue / orderCount : 0 },
    daily,
    bestSellers,
    deadStock: deadStock.slice(0, 200),
    lowStock: lowStock.slice(0, 200),
    channelErrors,
    meta: { days, capped, channels: selected.length },
  };
}
