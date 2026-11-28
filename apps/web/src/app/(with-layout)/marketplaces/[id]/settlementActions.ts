"use server";
// Trendyol hakediş mutabakatı: cari hesap ekstresi (canlı, yalnız okur) + panel sipariş kârıyla karşılaştırma.
import { getChannel, getChannelCredentials, listOrderPanelTotalsByNumbers } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { fetchTrendyolSettlements, realProfit, summarizeSettlements, type SettlementOrder, type SettlementTotals } from "@/lib/marketplace/trendyol/settlements";

export interface SettlementRow extends SettlementOrder {
  poolId: string | null; poolStatus: string | null;
  panelProfit: number | null; panelCommission: number | null; realProfit: number | null;
  /** Gerçek komisyon − panelin tahmini komisyonu (+ = tahminden fazla kesildi). */
  commissionDiff: number | null;
}
export interface SettlementReport {
  totals: SettlementTotals & { panelProfit: number; realProfit: number; matched: number; commissionDiff: number };
  rows: SettlementRow[]; truncated: boolean;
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
    const { orders, totals } = summarizeSettlements(rows);
    const nums = orders.map((o) => o.orderNumber).filter((n) => n && n !== "—");
    const panel = new Map((await listOrderPanelTotalsByNumbers(tid, channelId, nums)).map((p) => [p.orderNumber, p]));
    let panelProfit = 0, real = 0, matched = 0, commissionDiff = 0;
    const out: SettlementRow[] = orders.map((o) => {
      const p = panel.get(o.orderNumber);
      const rp = p ? realProfit(o, { profit: p.profit, commission: p.commission }) : null;
      const cd = p?.commission != null ? Math.round((o.commission - p.commission) * 100) / 100 : null;
      if (p?.profit != null && rp != null) { matched++; panelProfit += p.profit; real += rp; }
      if (cd != null) commissionDiff += cd;
      return { ...o, poolId: p?.id ?? null, poolStatus: p?.status ?? null, panelProfit: p?.profit ?? null, panelCommission: p?.commission ?? null, realProfit: rp, commissionDiff: cd };
    });
    out.sort((a, b) => (b.orderDate ?? "").localeCompare(a.orderDate ?? ""));
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { ok: true, report: { totals: { ...totals, panelProfit: r2(panelProfit), realProfit: r2(real), matched, commissionDiff: r2(commissionDiff) }, rows: out, truncated } };
  } catch (e) { return { ok: false, error: `Hakediş alınamadı: ${(e as Error).message}` }; }
}
