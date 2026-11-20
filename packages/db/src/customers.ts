// Müşteri CRM veri katmanı: sipariş havuzundan (orders) türetilmiş birleşik müşteri görünümü.
// Ayrı müşteri tablosu YOK — WooCommerce/pazaryeri müşteri API'sine gerek kalmadan, havuzdaki
// müşteri alanlarından (e-posta → telefon → ad sırasıyla anahtar) gruplanır.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

/** Müşteri gruplama anahtarı: e-posta, yoksa telefon, yoksa ad (küçük harf/trim). */
const KEY = sql`lower(nullif(trim(coalesce(nullif(trim(customer_email), ''), nullif(trim(customer_phone), ''), nullif(trim(customer_name), ''))), ''))`;
/** Ciro/kâr'a girmeyen (ölü) durumlar. */
const LIVE = sql`normalized_status not in ('cancelled','returned','refunded')`;

export interface CustomerRow {
  key: string;
  name: string | null; email: string | null; phone: string | null; taxId: string | null;
  orders: number; revenue: number; profit: number;
  lastOrder: string | null; firstOrder: string | null; sources: string[];
}

export interface CustomerListQuery {
  search?: string;
  sort?: { id: string; desc: boolean };
  pageIndex: number; pageSize: number;
}

const SORT_EXPR: Record<string, string> = {
  orders: "orders", revenue: "revenue", profit: "profit",
  lastOrder: "last_order", name: "name",
};

function searchClause(search?: string) {
  const s = (search ?? "").trim();
  if (!s) return sql``;
  const like = `%${s}%`;
  return sql` and (customer_name ilike ${like} or customer_email ilike ${like} or customer_phone ilike ${like} or customer_tax_id ilike ${like})`;
}

/** Sayfalanmış müşteri listesi (arama + sıralama). Anonim (anahtarsız) siparişler hariç. */
export async function listCustomers(tenantId: string, q: CustomerListQuery): Promise<{ rows: CustomerRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = sql`where ${KEY} is not null${searchClause(q.search)}`;
    const grouped = sql`
      select
        ${KEY} as key,
        (array_agg(customer_name order by order_date desc nulls last) filter (where customer_name is not null))[1] as name,
        (array_agg(customer_email order by order_date desc nulls last) filter (where customer_email is not null))[1] as email,
        (array_agg(customer_phone order by order_date desc nulls last) filter (where customer_phone is not null))[1] as phone,
        (array_agg(customer_tax_id order by order_date desc nulls last) filter (where customer_tax_id is not null))[1] as tax_id,
        count(*)::int as orders,
        coalesce(sum(total_amount) filter (where ${LIVE}), 0)::float8 as revenue,
        coalesce(sum(profit_total) filter (where ${LIVE}), 0)::float8 as profit,
        max(order_date) as last_order,
        min(order_date) as first_order,
        array_agg(distinct source::text) as sources
      from orders
      ${where}
      group by ${KEY}
    `;
    const sortId = q.sort && SORT_EXPR[q.sort.id] ? SORT_EXPR[q.sort.id] : "last_order";
    const dir = q.sort?.desc === false ? sql`asc` : sql`desc`;
    const offset = q.pageIndex * q.pageSize;

    const rows = await tx.execute(sql`
      select * from (${grouped}) g
      order by ${sql.raw(sortId)} ${dir} nulls last
      limit ${q.pageSize} offset ${offset}
    `);
    const totalRes = await tx.execute(sql`select count(*)::int as c from (${grouped}) g`);
    const list = (rows as unknown as Record<string, unknown>[]).map((r) => ({
      key: String(r.key),
      name: (r.name as string) ?? null, email: (r.email as string) ?? null,
      phone: (r.phone as string) ?? null, taxId: (r.tax_id as string) ?? null,
      orders: Number(r.orders), revenue: Number(r.revenue), profit: Number(r.profit),
      lastOrder: r.last_order ? new Date(r.last_order as string).toISOString() : null,
      firstOrder: r.first_order ? new Date(r.first_order as string).toISOString() : null,
      sources: Array.isArray(r.sources) ? (r.sources as string[]) : [],
    }));
    const total = Number((totalRes as unknown as Record<string, unknown>[])[0]?.c ?? 0);
    return { rows: list, total };
  });
}

export interface CustomerOrderRow {
  id: string; source: string; orderNumber: string | null; orderDate: string | null;
  normalizedStatus: string; totalAmount: number | null; profitTotal: number | null;
}

/** Müşterinin sipariş verdiği WooCommerce siteleri + o sitedeki EN SON sipariş (adresler canlı oradan okunur). */
export interface CustomerSite { channelId: string; channelName: string; latestOrderId: string; email: string | null }

/** Tek müşterinin özeti + sipariş listesi (anahtara göre). */
export async function getCustomerDetail(tenantId: string, key: string): Promise<{ customer: CustomerRow; orders: CustomerOrderRow[]; sites: CustomerSite[] } | null> {
  return withTenant(tenantId, async (tx) => {
    const match = sql`${KEY} = ${key}`;
    const aggRes = await tx.execute(sql`
      select
        (array_agg(customer_name order by order_date desc nulls last) filter (where customer_name is not null))[1] as name,
        (array_agg(customer_email order by order_date desc nulls last) filter (where customer_email is not null))[1] as email,
        (array_agg(customer_phone order by order_date desc nulls last) filter (where customer_phone is not null))[1] as phone,
        (array_agg(customer_tax_id order by order_date desc nulls last) filter (where customer_tax_id is not null))[1] as tax_id,
        count(*)::int as orders,
        coalesce(sum(total_amount) filter (where ${LIVE}), 0)::float8 as revenue,
        coalesce(sum(profit_total) filter (where ${LIVE}), 0)::float8 as profit,
        max(order_date) as last_order, min(order_date) as first_order,
        array_agg(distinct source::text) as sources
      from orders where ${match}
    `);
    const a = (aggRes as unknown as Record<string, unknown>[])[0];
    if (!a || Number(a.orders) === 0) return null;
    const customer: CustomerRow = {
      key,
      name: (a.name as string) ?? null, email: (a.email as string) ?? null,
      phone: (a.phone as string) ?? null, taxId: (a.tax_id as string) ?? null,
      orders: Number(a.orders), revenue: Number(a.revenue), profit: Number(a.profit),
      lastOrder: a.last_order ? new Date(a.last_order as string).toISOString() : null,
      firstOrder: a.first_order ? new Date(a.first_order as string).toISOString() : null,
      sources: Array.isArray(a.sources) ? (a.sources as string[]) : [],
    };
    const ordRes = await tx.execute(sql`
      select id, source::text as source, order_number, order_date, normalized_status::text as normalized_status,
             total_amount, profit_total
      from orders where ${match}
      order by order_date desc nulls last limit 200
    `);
    const orders = (ordRes as unknown as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), source: String(r.source), orderNumber: (r.order_number as string) ?? null,
      orderDate: r.order_date ? new Date(r.order_date as string).toISOString() : null,
      normalizedStatus: String(r.normalized_status),
      totalAmount: r.total_amount != null ? Number(r.total_amount) : null,
      profitTotal: r.profit_total != null ? Number(r.profit_total) : null,
    }));
    const siteRes = await tx.execute(sql`
      select distinct on (o.channel_id) o.channel_id, c.name as channel_name, o.external_order_no, o.customer_email
      from orders o join channels c on c.id = o.channel_id
      where o.source = 'woocommerce' and o.channel_id is not null and c.type = 'woocommerce' and ${match}
      order by o.channel_id, o.order_date desc nulls last
    `);
    const sites = (siteRes as unknown as Record<string, unknown>[]).map((r) => ({
      channelId: String(r.channel_id), channelName: String(r.channel_name), latestOrderId: String(r.external_order_no),
      email: (r.customer_email as string) ?? null,
    }));
    return { customer, orders, sites };
  });
}
