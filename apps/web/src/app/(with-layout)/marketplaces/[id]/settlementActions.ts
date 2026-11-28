"use server";
// Trendyol hakediş mutabakatı: cari hesap ekstresi (canlı, yalnız okur) + panel sipariş kârıyla karşılaştırma.
import { getChannel, getChannelCredentials, listOrderPanelTotalsByNumbers } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { cargoExVat, fetchTrendyolCargoCharges, fetchTrendyolSettlements, realProfit, summarizeSettlements, type CargoCharge, type SettlementOrder, type SettlementTotals } from "@/lib/marketplace/trendyol/settlements";

export interface SettlementRow extends SettlementOrder {
  poolId: string | null; poolStatus: string | null;
  panelProfit: number | null; panelCommission: number | null; realProfit: number | null;
  /** Gerçek komisyon − panelin tahmini komisyonu (+ = tahminden fazla kesildi). */
  commissionDiff: number | null;
  /** Trendyol kargo faturasındaki bedel (KDV dahil; gönderi + iade). null = bu sipariş henüz faturalanmadı. */
  cargo: number | null; cargoReturn: number | null; desi: number | null;
  /** Net hakediş − kargo bedeli (kargo faturası yoksa null). */
  netAfterCargo: number | null;
}
export interface SettlementReport {
  totals: SettlementTotals & { panelProfit: number; realProfit: number; matched: number; commissionDiff: number; cargo: number; cargoOrders: number; netAfterCargo: number };
  rows: SettlementRow[]; truncated: boolean;
  /** Kargo faturaları okunamadıysa nedeni (hakediş yine gösterilir). */
  cargoError: string | null; cargoInvoices: number; lastCargoInvoiceAt: string | null;
}

export async function trendyolSettlementsAction(channelId: string, fromIso: string, toIso: string): Promise<{ ok: boolean; error?: string; report?: SettlementReport }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "trendyol") return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Trendyol bağlantı bilgileri eksik." };
  const from = new Date(fromIso), to = new Date(toIso);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from) return { ok: false, error: "Tarih aralığı geçersiz." };
  if (to.getTime() - from.getTime() > 92 * 86_400_000) return { ok: false, error: "En çok 3 aylık aralık seçilebilir." };
  try {
    const { rows, truncated } = await fetchTrendyolSettlements(c, from, to);
    let cargoMap = new Map<string, CargoCharge>(), cargoError: string | null = null, cargoInvoices = 0, lastCargoInvoiceAt: string | null = null;
    try { const cg = await fetchTrendyolCargoCharges(c, from, to); cargoMap = cg.charges; cargoInvoices = cg.invoices; lastCargoInvoiceAt = cg.lastInvoiceAt; }
    catch (e) { cargoError = (e as Error).message; }
    const { orders, totals } = summarizeSettlements(rows);
    const nums = orders.map((o) => o.orderNumber).filter((n) => n && n !== "—");
    const panel = new Map((await listOrderPanelTotalsByNumbers(tid, channelId, nums)).map((p) => [p.orderNumber, p]));
    let panelProfit = 0, real = 0, matched = 0, commissionDiff = 0, cargoSum = 0, cargoOrders = 0, netAfter = 0;
    const out: SettlementRow[] = orders.map((o) => {
      const p = panel.get(o.orderNumber);
      const cg = cargoMap.get(o.orderNumber) ?? null;
      const base = p ? realProfit(o, { profit: p.profit, commission: p.commission }) : null;
      // Kargo kâra KDV hariç yansır (panel kârı KDV hariç); faturası henüz kesilmemiş siparişte kargo düşülmez.
      const rp = base != null && cg ? Math.round((base - cargoExVat(cg.total)) * 100) / 100 : base;
      if (cg) { cargoSum += cg.total; cargoOrders++; netAfter += o.net - cg.total; }
      const cd = p?.commission != null ? Math.round((o.commission - p.commission) * 100) / 100 : null;
      if (p?.profit != null && rp != null) { matched++; panelProfit += p.profit; real += rp; }
      if (cd != null) commissionDiff += cd;
      return { ...o, poolId: p?.id ?? null, poolStatus: p?.status ?? null, panelProfit: p?.profit ?? null, panelCommission: p?.commission ?? null, realProfit: rp, commissionDiff: cd,
        cargo: cg ? cg.total : null, cargoReturn: cg?.returns || null, desi: cg?.desi ?? null, netAfterCargo: cg ? Math.round((o.net - cg.total) * 100) / 100 : null };
    });
    out.sort((a, b) => (b.orderDate ?? "").localeCompare(a.orderDate ?? ""));
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { ok: true, report: {
      totals: { ...totals, panelProfit: r2(panelProfit), realProfit: r2(real), matched, commissionDiff: r2(commissionDiff), cargo: r2(cargoSum), cargoOrders, netAfterCargo: r2(netAfter) },
      rows: out, truncated, cargoError, cargoInvoices, lastCargoInvoiceAt,
    } };
  } catch (e) { return { ok: false, error: `Hakediş alınamadı: ${(e as Error).message}` }; }
}
