"use server";
// Kârlılık raporu: sipariş havuzundan (net kâr) kanal/kaynak/ürün kırılımı + günlük seri.
import {
  orderAggregates, orderProfitByChannel, orderProfitBySource, orderDailySeries, listProductProfitPage,
  type ProfitGroupRow, type OrderDailyPoint, type OrderPoolFilters, type ProductProfitPage, type OrderSourceKind,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export interface ProfitReport {
  /** noProfitCount: kârı hesaplanamayan sipariş (karta bağlı olmayan kalem); profitRevenue: kârı bilinen siparişlerin cirosu (marj bununla). */
  summary: { count: number; revenue: number; cost: number; profit: number; noProfitCount: number; profitRevenue: number };
  byChannel: ProfitGroupRow[];
  bySource: ProfitGroupRow[];
  daily: OrderDailyPoint[];
}

export async function profitReportAction(range: { from?: string; to?: string }): Promise<ProfitReport> {
  const tid = await currentTenantId();
  const empty: ProfitReport = { summary: { count: 0, revenue: 0, cost: 0, profit: 0, noProfitCount: 0, profitRevenue: 0 }, byChannel: [], bySource: [], daily: [] };
  if (!tid) return empty;
  const filters: OrderPoolFilters = {
    from: range.from ? new Date(range.from + "T00:00:00") : undefined,
    to: range.to ? new Date(range.to + "T23:59:59") : undefined,
  };
  const [summary, byChannel, bySource, daily] = await Promise.all([
    orderAggregates(tid, filters),
    orderProfitByChannel(tid, filters),
    orderProfitBySource(tid, filters),
    orderDailySeries(tid, filters),
  ]);
  return { summary, byChannel, bySource, daily };
}

/** Ürün-kâr gridi sayfası: tarih aralığı + kanal filtresi + arama/sıralama/sayfalama. */
export async function fetchProductProfitPage(
  q: DataGridQuery, range: { from?: string; to?: string }, source?: string,
): Promise<ProductProfitPage> {
  const tid = await currentTenantId();
  const empty: ProductProfitPage = { rows: [], total: 0, maxRevenue: 0, maxProfit: 0, maxQty: 0, maxOrders: 0 };
  if (!tid) return empty;
  const filters: OrderPoolFilters = {
    from: range.from ? new Date(range.from + "T00:00:00") : undefined,
    to: range.to ? new Date(range.to + "T23:59:59") : undefined,
    source: source ? (source as OrderSourceKind) : undefined,
  };
  return listProductProfitPage(tid, filters, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
  });
}
