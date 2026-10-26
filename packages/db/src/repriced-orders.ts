// Rakip Fiyat Takibi > Siparişler: otomatik fiyat (repricing) etkinken gelen sipariş kalemleri. Kaynak = sipariş
// içeri alınırken kaleme dondurulan order_items.reprice_price / reprice_rule_id (0177).
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

export interface RepricedOrderRow {
  orderId: string; orderNumber: string | null; orderDate: string | null; status: string;
  channel: string | null; source: string;
  mscId: string | null; productName: string | null; quantity: number;
  unitPrice: number | null; repricePrice: number | null; ruleName: string | null; lineProfit: number | null;
}

export async function listRepricedOrders(tenantId: string, days = 90): Promise<RepricedOrderRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = (await tx.execute(sql`
      select o.id order_id, coalesce(o.order_number, o.external_order_no) order_number, o.order_date, o.normalized_status status,
             coalesce(c.name, o.channel_name) channel, o.source, i.msc_id, coalesce(m.name, i.product_name) product_name,
             i.quantity, i.unit_price::float8 unit_price, i.reprice_price::float8 reprice_price, r.name rule_name, i.line_profit::float8 line_profit
        from order_items i join orders o on o.id = i.order_id
        left join channels c on c.id = o.channel_id
        left join master_stock_cards m on m.id = i.msc_id
        left join repricing_rules r on r.id = i.reprice_rule_id
       where i.tenant_id = ${tenantId}::uuid and i.reprice_price is not null
         and coalesce(o.order_date, o.created_at) >= now() - make_interval(days => ${days})
       order by coalesce(o.order_date, o.created_at) desc
       limit 1000`)) as unknown as Record<string, unknown>[];
    const num = (v: unknown) => (v == null ? null : Number(v));
    return rows.map((r) => ({
      orderId: String(r.order_id), orderNumber: (r.order_number as string) ?? null,
      orderDate: r.order_date ? new Date(r.order_date as string).toISOString() : null, status: String(r.status),
      channel: (r.channel as string) ?? null, source: String(r.source),
      mscId: (r.msc_id as string) ?? null, productName: (r.product_name as string) ?? null, quantity: Number(r.quantity ?? 1),
      unitPrice: num(r.unit_price), repricePrice: num(r.reprice_price), ruleName: (r.rule_name as string) ?? null, lineProfit: num(r.line_profit),
    }));
  });
}
