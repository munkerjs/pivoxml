// Ürün detayı > Siparişler: bu kartın (msc) geçtiği siparişler + özet. Ciro/kâr yalnız gerçekleşen siparişlerden
// (Hazırlanıyor + Kargoda + Tamamlandı) — sipariş havuzu ve Genel Bakış ile aynı tanım.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

export interface MscOrderLine {
  orderId: string; number: string; date: string | null; status: string; source: string; channelId: string | null; channelName: string | null;
  customer: string | null; currency: string; quantity: number; unitPrice: number; lineTotal: number; lineProfit: number | null; readOnly: boolean;
}
export interface MscOrderSummary { orders: number; realizedOrders: number; units: number; revenue: number; profit: number; cancelled: number; lastAt: string | null }

const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
const REAL = sql.raw(`o.normalized_status in ('processing','shipped','delivered')`);

export async function listMscOrders(tenantId: string, mscId: string, q: { from?: string; to?: string; limit?: number } = {}): Promise<{ lines: MscOrderLine[]; summary: MscOrderSummary }> {
  const day = sql.raw(`(o.order_date at time zone 'Europe/Istanbul')::date`);
  const conds = [sql`oi.msc_id = ${mscId}::uuid`];
  if (q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from)) conds.push(sql`${day} >= ${q.from}::date`);
  if (q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to)) conds.push(sql`${day} <= ${q.to}::date`);
  const where = sql.join(conds, sql` and `);
  return withTenant(tenantId, async (tx) => {
    const [s] = rowsOf<Record<string, unknown>>(await tx.execute(sql`select
        count(distinct o.id)::int orders, count(distinct o.id) filter (where ${REAL})::int realized,
        coalesce(sum(oi.quantity) filter (where ${REAL}), 0)::int units,
        coalesce(sum(oi.quantity * coalesce(oi.unit_price, 0)) filter (where ${REAL}), 0)::float8 revenue,
        coalesce(sum(oi.line_profit) filter (where ${REAL}), 0)::float8 profit,
        count(distinct o.id) filter (where o.normalized_status in ('cancelled','returned','refunded'))::int cancelled,
        max(o.order_date) last_at
      from order_items oi join orders o on o.id = oi.order_id where ${where}`));
    const lines = rowsOf<Record<string, unknown>>(await tx.execute(sql`select o.id::text oid, coalesce(o.order_number, o.external_order_no) num, o.order_date,
        o.normalized_status::text st, o.source::text src, o.channel_id::text chid, coalesce(c.name, o.channel_name) ch, o.customer_name, coalesce(o.currency, 'TRY') cur,
        oi.quantity, coalesce(oi.unit_price, 0)::float8 up, oi.line_profit::float8 lp, o.read_only
      from order_items oi join orders o on o.id = oi.order_id left join channels c on c.id = o.channel_id
      where ${where} order by o.order_date desc nulls last limit ${Math.min(500, q.limit ?? 200)}`)).map((r) => ({
        orderId: String(r.oid), number: String(r.num ?? "—"), date: r.order_date ? new Date(r.order_date as string).toISOString() : null,
        status: String(r.st), source: String(r.src), channelId: (r.chid as string) ?? null, channelName: (r.ch as string) ?? null,
        customer: (r.customer_name as string) ?? null, currency: String(r.cur), quantity: Number(r.quantity) || 0, unitPrice: Number(r.up) || 0,
        lineTotal: (Number(r.quantity) || 0) * (Number(r.up) || 0), lineProfit: r.lp == null ? null : Number(r.lp), readOnly: !!r.read_only,
      }));
    return {
      lines,
      summary: {
        orders: Number(s?.orders) || 0, realizedOrders: Number(s?.realized) || 0, units: Number(s?.units) || 0,
        revenue: Number(s?.revenue) || 0, profit: Number(s?.profit) || 0, cancelled: Number(s?.cancelled) || 0,
        lastAt: s?.last_at ? new Date(s.last_at as string).toISOString() : null,
      },
    };
  });
}
