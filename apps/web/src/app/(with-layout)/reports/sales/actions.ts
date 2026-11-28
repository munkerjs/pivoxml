"use server";
// Satış Analizleri: sipariş HAVUZUNDAKİ tüm siparişlerden (Woo + pazaryeri + dükkân) — canlı API çağrısı YOK.
// Ciro/kâr gerçekleşen siparişlerden (Hazırlanıyor + Kargoda + Tamamlandı). Net kâr/marj eski Kârlılık raporuyla aynı.
import {
  orderAggregates, orderProfitByChannel, orderProfitBySource, orderDailySeries,
  listSalesProductsPage, listUnsoldPublishedPage, getProductSalesDetail, listSalesReportChannels,
  listPendingSuggestionsForMsc, salesUnitsTotal, isMscTracked, listScrapeTargets,
  type ProfitGroupRow, type SalesProductPage, type UnsoldProductRow, type ProductSalesDetail, type OrderPoolFilters,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueScrape } from "@/lib/scraper/queue";
import { normalizeRange, previousRange, rangeBounds, fillDaily, type DayRange } from "@/lib/reports/salesRange";
import type { DataGridQuery } from "@/components/Common/DataGrid";
import { acceptSuggestions, addTrackingLink } from "../../pricing-rules/competitors/actions";

export interface SalesQuery { from?: string; to?: string; channelId?: string }

export interface SalesSummary { orders: number; revenue: number; cost: number; profit: number; noProfitCount: number; profitRevenue: number }
export interface SalesDailyPoint { day: string; revenue: number; profit: number; orders: number; cancelled: number }
export interface SalesOverview {
  range: DayRange; prevRange: DayRange;
  summary: SalesSummary; prev: SalesSummary; units: number; prevUnits: number;
  daily: SalesDailyPoint[];
  byChannel: ProfitGroupRow[]; bySource: ProfitGroupRow[];
}

const uuid = (s?: string) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : undefined);
const poolFilters = (r: DayRange, channelId?: string): OrderPoolFilters => ({ ...rangeBounds(r), channelId: uuid(channelId) });
const toSummary = (a: Awaited<ReturnType<typeof orderAggregates>>): SalesSummary =>
  ({ orders: a.count, revenue: a.revenue, cost: a.cost, profit: a.profit, noProfitCount: a.noProfitCount, profitRevenue: a.profitRevenue });

export async function listSalesChannelsAction(): Promise<{ id: string; name: string; type: string }[]> {
  const tid = await currentTenantId();
  return tid ? listSalesReportChannels(tid) : [];
}

const unitsOf = (tid: string, r: DayRange, channelId?: string) => salesUnitsTotal(tid, { ...r, channelId: uuid(channelId) });

export async function getSalesOverview(q: SalesQuery): Promise<SalesOverview | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const range = normalizeRange(q.from, q.to);
  const prevRange = previousRange(range);
  const f = poolFilters(range, q.channelId);
  // orderAggregates "count" tüm durumları sayar → gerçekleşen sipariş adedi günlük seriden (durum kırılımı) hesaplanır.
  const [agg, prevAgg, daily, prevDaily, byChannel, bySource, units, prevUnits] = await Promise.all([
    orderAggregates(tid, f), orderAggregates(tid, poolFilters(prevRange, q.channelId)),
    orderDailySeries(tid, f), orderDailySeries(tid, poolFilters(prevRange, q.channelId)),
    orderProfitByChannel(tid, f), orderProfitBySource(tid, f),
    unitsOf(tid, range, q.channelId), unitsOf(tid, prevRange, q.channelId),
  ]);
  const realized = (d: { delivered: number; shipped: number; processing: number }) => d.delivered + d.shipped + d.processing;
  const summary = { ...toSummary(agg), orders: daily.reduce((s, d) => s + realized(d), 0) };
  const prev = { ...toSummary(prevAgg), orders: prevDaily.reduce((s, d) => s + realized(d), 0) };
  const pts: SalesDailyPoint[] = daily.map((d) => ({ day: d.day, revenue: d.revenue, profit: d.profit, orders: realized(d), cancelled: d.cancelled + d.returned }));
  return {
    range, prevRange, summary, prev, units, prevUnits,
    daily: fillDaily(pts, range, (day) => ({ day, revenue: 0, profit: 0, orders: 0, cancelled: 0 })),
    byChannel, bySource,
  };
}

export async function fetchSalesProducts(g: DataGridQuery, q: SalesQuery): Promise<SalesProductPage> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0, maxUnits: 0, maxRevenue: 0 };
  const r = normalizeRange(q.from, q.to);
  return listSalesProductsPage(tid, { ...r, channelId: uuid(q.channelId) }, { pageIndex: g.pageIndex, pageSize: g.pageSize, sort: g.sorting[0], search: g.globalFilter || undefined });
}

export async function fetchUnsoldProducts(g: DataGridQuery, q: SalesQuery & { inStockOnly?: boolean }): Promise<{ rows: UnsoldProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const r = normalizeRange(q.from, q.to);
  return listUnsoldPublishedPage(tid, { ...r, channelId: uuid(q.channelId), inStockOnly: q.inStockOnly }, { pageIndex: g.pageIndex, pageSize: g.pageSize, sort: g.sorting[0], search: g.globalFilter || undefined });
}

export async function getProductDetailAction(key: string, q: SalesQuery): Promise<(ProductSalesDetail & { range: DayRange }) | null> {
  const tid = await currentTenantId();
  if (!tid || !key) return null;
  const range = normalizeRange(q.from, q.to);
  const d = await getProductSalesDetail(tid, key, { ...range, channelId: uuid(q.channelId) });
  return { ...d, range, daily: fillDaily(d.daily, range, (day) => ({ day, orders: 0, units: 0, revenue: 0, profit: 0 })) };
}

// ————— Fiyat takibine ekle (Rakip Fiyat Takibi) —————
export type TrackResult =
  | { status: "already" }
  | { status: "added"; accepted: number; skipped: number; error?: string }
  | { status: "needUrl"; targets: { id: string; name: string; baseUrl: string }[]; suggestions: { id: string; targetName: string; url: string; compName: string | null }[] }
  | { status: "error"; error: string };

/** Tek tuş: ürün zaten takipteyse söyler; doğrulanmış rakip önerisi (Ürün Önerileri, "eşleşir") varsa onları takibe
 *  alır (paket limiti uygulanır); yoksa rakip site + ürün adresi sorulur. */
export async function trackProductAction(mscId: string): Promise<TrackResult> {
  const tid = await currentTenantId();
  if (!tid) return { status: "error", error: "Oturum yok." };
  if (!uuid(mscId)) return { status: "error", error: "Bu satır bir ürün kartına bağlı değil; önce ürünü karta bağlayın." };
  if (await isMscTracked(tid, mscId)) return { status: "already" };
  const [sugs, targets] = await Promise.all([listPendingSuggestionsForMsc(tid, mscId), listScrapeTargets(tid)]);
  const sure = sugs.filter((s) => s.verdict === "accept");
  if (sure.length) {
    const r = await acceptSuggestions({ ids: sure.map((s) => s.id) });
    if (!r.ok) return { status: "error", error: r.error ?? "Takibe alınamadı." };
    if (r.accepted === 0) return { status: "error", error: r.error ?? "Takibe alınamadı." };
    return { status: "added", accepted: r.accepted, skipped: r.skipped, error: r.error };
  }
  const tName = new Map(targets.map((t) => [t.id, t.name]));
  return {
    status: "needUrl",
    targets: targets.map((t) => ({ id: t.id, name: t.name, baseUrl: t.baseUrl })),
    suggestions: sugs.map((s) => ({ id: s.id, targetName: tName.get(s.targetId) ?? "—", url: s.url, compName: s.compName })),
  };
}

/** Şüpheli öneriyi kullanıcı onayıyla takibe al. */
export async function acceptSuggestionAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const r = await acceptSuggestions({ ids: [id] });
  return r.accepted > 0 ? { ok: true } : { ok: false, error: r.error ?? "Takibe alınamadı (öneri artık beklemede değil)." };
}

/** Elle: rakip site + ürün adresi → takip kaydı + fiyatı hemen çek. */
export async function addTrackingUrlAction(mscId: string, targetId: string, url: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) return { ok: false, error: "Ürün adresi http:// ya da https:// ile başlamalı." };
  // Rapordan hızlı ekleme: tüm sitelerle kıyaslanır (Rakip Fiyat Takibi'nde linki düzenleyip site daraltılabilir).
  const r = await addTrackingLink(mscId, null, targetId, u, []);
  if (r.ok) await enqueueScrape({ tenantId: tid, targetId, trigger: "manual" }).catch(() => {});
  return r;
}
