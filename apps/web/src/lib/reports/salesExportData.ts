// Satış Analizleri dışa aktarım verisi (sunucu): Excel ucu ve PDF (yazdırma) sayfası bunu kullanır.
import {
  orderAggregates, orderProfitByChannel, orderProfitBySource, orderDailySeries,
  listSalesProductsPage, listUnsoldPublishedPage, listSalesReportChannels, salesUnitsTotal, type OrderPoolFilters,
} from "@velocity/db";
import { normalizeRange, previousRange, rangeBounds, fillDaily } from "./salesRange";
import type { SalesExportData } from "./salesExport";

const uuid = (s?: string | null) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : undefined);

export async function loadSalesExportData(
  tenantId: string, q: { from?: string | null; to?: string | null; channelId?: string | null },
  limits: { products: number; unsold: number } = { products: 5000, unsold: 5000 },
): Promise<SalesExportData> {
  const range = normalizeRange(q.from, q.to);
  const prevRange = previousRange(range);
  const channelId = uuid(q.channelId);
  const pf = (r: typeof range): OrderPoolFilters => ({ ...rangeBounds(r), channelId });
  const [agg, prevAgg, daily, prevDaily, byChannel, bySource, units, prevUnits, products, unsold, channels] = await Promise.all([
    orderAggregates(tenantId, pf(range)), orderAggregates(tenantId, pf(prevRange)),
    orderDailySeries(tenantId, pf(range)), orderDailySeries(tenantId, pf(prevRange)),
    orderProfitByChannel(tenantId, pf(range)), orderProfitBySource(tenantId, pf(range)),
    salesUnitsTotal(tenantId, { ...range, channelId }), salesUnitsTotal(tenantId, { ...prevRange, channelId }),
    listSalesProductsPage(tenantId, { ...range, channelId }, { pageIndex: 0, pageSize: limits.products, sort: { id: "units", desc: true } }),
    listUnsoldPublishedPage(tenantId, { ...range, channelId, inStockOnly: true }, { pageIndex: 0, pageSize: limits.unsold, sort: { id: "stock", desc: true } }),
    listSalesReportChannels(tenantId),
  ]);
  const realized = (d: { delivered: number; shipped: number; processing: number }) => d.delivered + d.shipped + d.processing;
  const sum = (a: typeof agg, list: typeof daily) => ({
    orders: list.reduce((s, d) => s + realized(d), 0), revenue: a.revenue, cost: a.cost, profit: a.profit,
    noProfitCount: a.noProfitCount, profitRevenue: a.profitRevenue,
  });
  return {
    range, channelName: channelId ? channels.find((c) => c.id === channelId)?.name ?? null : null,
    summary: sum(agg, daily), prev: sum(prevAgg, prevDaily), units, prevUnits,
    daily: fillDaily(daily.map((d) => ({ day: d.day, orders: realized(d), revenue: d.revenue, profit: d.profit, cancelled: d.cancelled + d.returned })), range,
      (day) => ({ day, orders: 0, revenue: 0, profit: 0, cancelled: 0 })),
    products: products.rows, unsold: unsold.rows,
    byChannel: byChannel.map((g) => ({ label: g.label, count: g.count, revenue: g.revenue, commission: g.commission, profit: g.profit })),
    bySource: bySource.map((g) => ({ label: g.key, count: g.count, revenue: g.revenue, commission: g.commission, profit: g.profit })),
  };
}
