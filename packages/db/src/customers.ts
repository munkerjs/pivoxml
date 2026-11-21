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
  /** Site üyeliği (0199 site_customers; eklenti ≥0.75.0): tüm sitelerde en son aktiflik, sepet toplamı. */
  lastActive?: string | null; cartCount?: number; cartTotal?: number; cartUpdated?: string | null; registered?: string | null;
}

export interface CustomerListFilters {
  /** Bu tarih aralığında (İstanbul günü, YYYY-MM-DD) en az bir siparişi olanlar. */
  orderFrom?: string; orderTo?: string;
  /** Son aktiflik aralığı (sitedeki üye hesabı). */
  activeFrom?: string; activeTo?: string;
  /** has = sipariş vermiş, none = hiç sipariş vermemiş üye. */
  orderState?: "has" | "none";
  /** Sepetinde ürün olanlar. */
  hasCart?: boolean;
}

export interface CustomerListQuery extends CustomerListFilters {
  search?: string;
  sort?: { id: string; desc: boolean };
  pageIndex: number; pageSize: number;
}

const SORT_EXPR: Record<string, string> = {
  orders: "orders", revenue: "revenue", profit: "profit",
  lastOrder: "last_order", name: "name", lastActive: "last_active", cartTotal: "cart_total",
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** İstanbul gününün başlangıcı (YYYY-MM-DD) → timestamptz; geçersizse null. */
const dayStart = (d?: string) => (d && DAY.test(d) ? sql`(${d}::date::timestamp at time zone 'Europe/Istanbul')` : null);
const dayEnd = (d?: string) => (d && DAY.test(d) ? sql`((${d}::date + 1)::timestamp at time zone 'Europe/Istanbul')` : null);

function rangeCond(col: ReturnType<typeof sql.raw>, from?: string, to?: string) {
  const a = dayStart(from), b = dayEnd(to);
  if (!a && !b) return null;
  return sql`${col} is not null${a ? sql` and ${col} >= ${a}` : sql``}${b ? sql` and ${col} < ${b}` : sql``}`;
}

function searchClause(search?: string) {
  const s = (search ?? "").trim();
  if (!s) return sql``;
  const like = `%${s}%`;
  return sql` and (g.name ilike ${like} or g.email ilike ${like} or g.phone ilike ${like} or g.tax_id ilike ${like})`;
}

/** Sayfalanmış müşteri listesi: sipariş havuzu + site üyeleri (siparişsiz üyeler dahil), arama + süzgeç + sıralama. */
export async function listCustomers(tenantId: string, q: CustomerListQuery): Promise<{ rows: CustomerRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const orderRange = rangeCond(sql.raw("order_date"), q.orderFrom, q.orderTo);
    const grouped = sql`
      with o as (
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
          array_agg(distinct source::text) as sources,
          ${orderRange ? sql`count(*) filter (where ${orderRange})::int` : sql`0`} as range_orders
        from orders
        where ${KEY} is not null
        group by ${KEY}
      ), s as (
        select email as key,
          (array_agg(name order by last_active_at desc nulls last) filter (where name is not null))[1] as name,
          (array_agg(phone order by last_active_at desc nulls last) filter (where phone is not null and phone <> ''))[1] as phone,
          max(last_active_at) as last_active, sum(cart_count)::int as cart_count, sum(cart_total)::float8 as cart_total,
          max(cart_updated_at) as cart_updated, min(registered_at) as registered
        from site_customers
        group by email
      )
      select
        coalesce(o.key, s.key) as key,
        coalesce(o.name, s.name) as name,
        coalesce(o.email, s.key) as email,
        coalesce(o.phone, s.phone) as phone,
        o.tax_id,
        coalesce(o.orders, 0) as orders,
        coalesce(o.revenue, 0)::float8 as revenue,
        coalesce(o.profit, 0)::float8 as profit,
        o.last_order, o.first_order,
        coalesce(o.sources, '{}'::text[]) as sources,
        coalesce(o.range_orders, 0) as range_orders,
        s.last_active, coalesce(s.cart_count, 0) as cart_count, coalesce(s.cart_total, 0)::float8 as cart_total,
        s.cart_updated, s.registered
      from o full join s on s.key = o.key
    `;
    const conds = [sql`true`];
    if (orderRange) conds.push(sql`g.range_orders > 0`);
    const act = rangeCond(sql.raw("g.last_active"), q.activeFrom, q.activeTo);
    if (act) conds.push(act);
    if (q.orderState === "has") conds.push(sql`g.orders > 0`);
    if (q.orderState === "none") conds.push(sql`g.orders = 0`);
    if (q.hasCart) conds.push(sql`g.cart_count > 0`);
    const where = sql`where ${sql.join(conds, sql` and `)}${searchClause(q.search)}`;

    const sortId = q.sort && SORT_EXPR[q.sort.id] ? SORT_EXPR[q.sort.id] : "last_order";
    const dir = q.sort?.desc === false ? sql`asc` : sql`desc`;
    const offset = q.pageIndex * q.pageSize;

    const rows = await tx.execute(sql`
      select * from (${grouped}) g ${where}
      order by ${sql.raw(sortId)} ${dir} nulls last, g.key
      limit ${q.pageSize} offset ${offset}
    `);
    const totalRes = await tx.execute(sql`select count(*)::int as c from (${grouped}) g ${where}`);
    const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
    const list = (rows as unknown as Record<string, unknown>[]).map((r) => ({
      key: String(r.key),
      name: (r.name as string) ?? null, email: (r.email as string) ?? null,
      phone: (r.phone as string) ?? null, taxId: (r.tax_id as string) ?? null,
      orders: Number(r.orders), revenue: Number(r.revenue), profit: Number(r.profit),
      lastOrder: iso(r.last_order), firstOrder: iso(r.first_order),
      sources: Array.isArray(r.sources) ? (r.sources as string[]) : [],
      lastActive: iso(r.last_active), cartCount: Number(r.cart_count ?? 0), cartTotal: Number(r.cart_total ?? 0),
      cartUpdated: iso(r.cart_updated), registered: iso(r.registered),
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
    // Site üyeliği (siparişsiz üye de olabilir): anahtar = küçük harf e-posta.
    const memRes = await tx.execute(sql`
      select sc.channel_id, c.name as channel_name, sc.email, sc.name, sc.phone, sc.last_active_at, sc.cart_count, sc.cart_total,
             sc.cart_updated_at, sc.registered_at
      from site_customers sc join channels c on c.id = sc.channel_id
      where sc.email = ${key}
      order by sc.last_active_at desc nulls last
    `);
    const mem = memRes as unknown as Record<string, unknown>[];
    const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
    const memberInfo = mem.length ? {
      lastActive: iso(mem[0].last_active_at),
      cartCount: mem.reduce((n, m) => n + Number(m.cart_count ?? 0), 0),
      cartTotal: mem.reduce((n, m) => n + Number(m.cart_total ?? 0), 0),
      cartUpdated: mem.map((m) => iso(m.cart_updated_at)).filter(Boolean).sort().pop() ?? null,
      registered: mem.map((m) => iso(m.registered_at)).filter(Boolean).sort()[0] ?? null,
    } : {};
    const memberSites = (have: Set<string>): CustomerSite[] => mem.filter((m) => !have.has(String(m.channel_id))).map((m) => ({
      channelId: String(m.channel_id), channelName: String(m.channel_name), latestOrderId: "", email: (m.email as string) ?? null,
    }));
    if (!a || Number(a.orders) === 0) {
      if (!mem.length) return null;
      return {
        customer: {
          key, name: (mem.find((x) => x.name)?.name as string) ?? null, email: key,
          phone: (mem.find((x) => x.phone)?.phone as string) || null, taxId: null,
          orders: 0, revenue: 0, profit: 0, lastOrder: null, firstOrder: null, sources: [], ...memberInfo,
        },
        orders: [], sites: memberSites(new Set()),
      };
    }
    const customer: CustomerRow = {
      key,
      name: (a.name as string) ?? null, email: (a.email as string) ?? null,
      phone: (a.phone as string) ?? null, taxId: (a.tax_id as string) ?? null,
      orders: Number(a.orders), revenue: Number(a.revenue), profit: Number(a.profit),
      lastOrder: a.last_order ? new Date(a.last_order as string).toISOString() : null,
      firstOrder: a.first_order ? new Date(a.first_order as string).toISOString() : null,
      sources: Array.isArray(a.sources) ? (a.sources as string[]) : [],
      ...memberInfo,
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
    return { customer, orders, sites: [...sites, ...memberSites(new Set(sites.map((x) => x.channelId)))] };
  });
}
