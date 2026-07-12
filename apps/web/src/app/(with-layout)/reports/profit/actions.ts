"use server";
// Kârlılık raporu: sipariş havuzundan (net kâr) kanal/kaynak/ürün kırılımı + günlük seri.
import {
  orderAggregates, orderProfitByChannel, orderProfitBySource, topProductsByProfit, orderDailySeries,
  type ProfitGroupRow, type TopProductRow, type OrderDailyPoint, type OrderPoolFilters,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface ProfitReport {
  summary: { count: number; revenue: number; cost: number; profit: number };
  byChannel: ProfitGroupRow[];
  bySource: ProfitGroupRow[];
  topProducts: TopProductRow[];
  daily: OrderDailyPoint[];
}

export async function profitReportAction(range: { from?: string; to?: string }): Promise<ProfitReport> {
  const tid = await currentTenantId();
  const empty: ProfitReport = { summary: { count: 0, revenue: 0, cost: 0, profit: 0 }, byChannel: [], bySource: [], topProducts: [], daily: [] };
  if (!tid) return empty;
  const filters: OrderPoolFilters = {
    from: range.from ? new Date(range.from) : undefined,
    to: range.to ? new Date(range.to + "T23:59:59") : undefined,
  };
  const [summary, byChannel, bySource, topProducts, daily] = await Promise.all([
    orderAggregates(tid, filters),
    orderProfitByChannel(tid, filters),
    orderProfitBySource(tid, filters),
    topProductsByProfit(tid, filters, 20),
    orderDailySeries(tid, filters),
  ]);
  return { summary, byChannel, bySource, topProducts, daily };
}
