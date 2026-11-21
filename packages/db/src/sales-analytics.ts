// Satış Analizleri (Raporlar): sipariş HAVUZUNDAKİ tüm siparişler üzerinden kalem bazlı ürün raporu.
// Ciro/kâr yalnız gerçekleşen siparişlerden (Hazırlanıyor + Kargoda + Tamamlandı) — sipariş havuzu, Kârlılık ve
// ürün detayı > Siparişler ile aynı tanım. Tarih süzgeci İstanbul günüdür (from/to = YYYY-MM-DD, ikisi de dahil).
import { sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";

const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
const REAL = sql.raw(`o.normalized_status in ('processing','shipped','delivered')`);
const DEAD = sql.raw(`o.normalized_status in ('cancelled','returned','refunded')`);
const DAY = sql.raw(`(o.order_date at time zone 'Europe/Istanbul')::date`);
const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isUuid = (s: string | undefined): s is string => !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Ürün grubu anahtarı: karta bağlı kalem "m:<msc id>", bağlı olmayan "n:<ad|sku|barkod>". */
const KEY = sql.raw(`case when oi.msc_id is not null then 'm:' || oi.msc_id::text else 'n:' || coalesce(nullif(oi.product_name, ''), oi.sku, oi.barcode, '—') end`);

export interface SalesFilter { from?: string; to?: string; channelId?: string }

function orderConds(f: SalesFilter): SQL[] {
  const c: SQL[] = [sql`o.order_date is not null`];
  if (isDay(f.from)) c.push(sql`${DAY} >= ${f.from}::date`);
  if (isDay(f.to)) c.push(sql`${DAY} <= ${f.to}::date`);
  if (isUuid(f.channelId)) c.push(sql`o.channel_id = ${f.channelId}::uuid`);
  return c;
}

export interface SalesProductRow {
  key: string; mscId: string | null; name: string; sku: string | null; barcode: string | null; image: string | null;
  stock: number | null; sources: string[];
  units: number; orders: number; revenue: number; profit: number | null; profitRevenue: number;
  cancelledUnits: number; lastSoldAt: string | null;
}
export interface SalesProductPage { rows: SalesProductRow[]; total: number; maxUnits: number; maxRevenue: number }

const PRODUCT_SORT: Record<string, string> = {
  name: "name", units: "units", orders: "orders", revenue: "revenue", profit: "profit",
  margin: "(case when profit_revenue > 0 then profit / profit_revenue end)", cancelledUnits: "cancelled_units", lastSoldAt: "last_sold_at",
};

/** Kalem bazında ürün satışları (en çok satanlar). Sıralanabilir, aranabilir, sayfalı. Yalnız gerçekleşen satışı olan ürünler. */
export async function listSalesProductsPage(
  tenantId: string, f: SalesFilter,
  q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string },
): Promise<SalesProductPage> {
  const where = sql.join(orderConds(f), sql` and `);
  const s = (q.search ?? "").trim();
  const searchSql = s ? sql`and (name ilike ${"%" + s + "%"} or sku ilike ${"%" + s + "%"} or barcode ilike ${"%" + s + "%"})` : sql``;
  const sortExpr = PRODUCT_SORT[q.sort?.id ?? ""] ?? "units";
  const dir = q.sort?.desc === false ? "asc" : "desc";
  const size = Math.min(Math.max(q.pageSize, 1), 5000);
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      with g as (
        select ${KEY} k, max(oi.msc_id::text) msc_id, max(oi.product_name) pname, max(oi.sku) isku, max(oi.barcode) ibarcode,
          coalesce(sum(oi.quantity) filter (where ${REAL}), 0)::int units,
          count(distinct o.id) filter (where ${REAL})::int orders,
          coalesce(sum(coalesce(oi.unit_price, 0) * oi.quantity) filter (where ${REAL}), 0)::float8 revenue,
          (sum(oi.line_profit) filter (where ${REAL}))::float8 profit,
          coalesce(sum(coalesce(oi.unit_price, 0) * oi.quantity) filter (where ${REAL} and oi.line_profit is not null), 0)::float8 profit_revenue,
          coalesce(sum(oi.quantity) filter (where ${DEAD}), 0)::int cancelled_units,
          max(o.order_date) filter (where ${REAL}) last_sold_at,
          array_agg(distinct o.source::text) sources
        from order_items oi join orders o on o.id = oi.order_id
        where ${where}
        group by 1
      ), j as (
        select g.*, coalesce(nullif(m.name, ''), g.pname, g.isku, g.ibarcode, '—') name, coalesce(m.sku, g.isku) sku,
          coalesce(m.barcode, g.ibarcode) barcode, m.images ->> 0 image, m.stock
        from g left join master_stock_cards m on m.id = g.msc_id::uuid
        where g.units > 0
      )
      select j.*, count(*) over () total, max(units) over () max_units, max(revenue) over () max_revenue
      from j where true ${searchSql}
      order by ${sql.raw(sortExpr)} ${sql.raw(dir)} nulls last, k
      limit ${size} offset ${Math.max(q.pageIndex, 0) * size}`));
    const first = rows[0] ?? {};
    return {
      rows: rows.map((r) => ({
        key: String(r.k), mscId: (r.msc_id as string) ?? null, name: String(r.name ?? "—"), sku: (r.sku as string) ?? null,
        barcode: (r.barcode as string) ?? null, image: (r.image as string) ?? null, stock: r.stock == null ? null : Number(r.stock),
        sources: ((r.sources as string[]) ?? []).filter(Boolean),
        units: Number(r.units) || 0, orders: Number(r.orders) || 0, revenue: Number(r.revenue) || 0,
        profit: r.profit == null ? null : Number(r.profit), profitRevenue: Number(r.profit_revenue) || 0,
        cancelledUnits: Number(r.cancelled_units) || 0,
        lastSoldAt: r.last_sold_at ? new Date(r.last_sold_at as string).toISOString() : null,
      })),
      total: Number(first.total) || 0, maxUnits: Number(first.max_units) || 0, maxRevenue: Number(first.max_revenue) || 0,
    };
  });
}

export interface UnsoldProductRow {
  mscId: string; name: string; sku: string | null; image: string | null; stock: number; brand: string | null; category: string | null;
  sites: number; price: number | null; publishedSince: string | null; lastSoldAt: string | null;
}
const UNSOLD_SORT: Record<string, string> = {
  name: "name", stock: "stock", sites: "sites", price: "price", publishedSince: "published_since", lastSoldAt: "last_sold_at",
};

/** Yayında olup seçili dönemde HİÇ satılmayan kartlar (aktif e-ticaret sitelerindeki yayınlar; site süzgeci varsa o site).
 *  inStockOnly → yalnız stoğu olanlar (ölü stok). */
export async function listUnsoldPublishedPage(
  tenantId: string, f: SalesFilter & { inStockOnly?: boolean },
  q: { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string },
): Promise<{ rows: UnsoldProductRow[]; total: number }> {
  const oc = orderConds(f);
  const chPub = isUuid(f.channelId) ? sql`and p.channel_id = ${f.channelId}::uuid` : sql``;
  const s = (q.search ?? "").trim();
  const searchSql = s ? sql`and (m.name ilike ${"%" + s + "%"} or m.sku ilike ${"%" + s + "%"} or m.barcode ilike ${"%" + s + "%"})` : sql``;
  const stockSql = f.inStockOnly ? sql`and m.stock > 0` : sql``;
  const sortExpr = UNSOLD_SORT[q.sort?.id ?? ""] ?? "stock";
  const dir = q.sort?.desc === false ? "asc" : "desc";
  const size = Math.min(Math.max(q.pageSize, 1), 5000);
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      with pub as (
        select p.msc_id, count(distinct p.channel_id)::int sites, max(p.last_synced_price)::float8 price, min(p.created_at) published_since
        from msc_publications p join channels c on c.id = p.channel_id and c.status and c.purpose = 'store'
        where p.status = 'published' ${chPub}
        group by p.msc_id
      ), sold as (
        select distinct oi.msc_id from order_items oi join orders o on o.id = oi.order_id
        where oi.msc_id is not null and ${REAL} and ${sql.join(oc, sql` and `)}
      )
      select m.id, coalesce(nullif(m.name, ''), m.sku, '—') name, m.sku, m.images ->> 0 image, m.stock, m.brand, m.category,
        pub.sites, pub.price, pub.published_since,
        (select max(o2.order_date) from order_items i2 join orders o2 on o2.id = i2.order_id
          where i2.msc_id = m.id and o2.normalized_status in ('processing','shipped','delivered')) last_sold_at,
        count(*) over () total
      from pub join master_stock_cards m on m.id = pub.msc_id and m.deleted_at is null
      where not exists (select 1 from sold where sold.msc_id = m.id) ${stockSql} ${searchSql}
      order by ${sql.raw(sortExpr)} ${sql.raw(dir)} nulls last, m.id
      limit ${size} offset ${Math.max(q.pageIndex, 0) * size}`));
    return {
      rows: rows.map((r) => ({
        mscId: String(r.id), name: String(r.name ?? "—"), sku: (r.sku as string) ?? null, image: (r.image as string) ?? null,
        stock: Number(r.stock) || 0, brand: (r.brand as string) ?? null, category: (r.category as string) ?? null,
        sites: Number(r.sites) || 0, price: r.price == null ? null : Number(r.price),
        publishedSince: r.published_since ? new Date(r.published_since as string).toISOString() : null,
        lastSoldAt: r.last_sold_at ? new Date(r.last_sold_at as string).toISOString() : null,
      })),
      total: Number(rows[0]?.total) || 0,
    };
  });
}

export interface ProductSeriesPoint { day: string; orders: number; units: number; revenue: number; profit: number }
export interface ProductSalesDetail {
  daily: ProductSeriesPoint[];
  byChannel: { label: string; orders: number; units: number; revenue: number }[];
  recent: { orderId: string; number: string; date: string | null; status: string; channel: string | null; quantity: number; unitPrice: number; lineProfit: number | null }[];
}

/** Tek ürünün dönem içi günlük sipariş/adet/ciro serisi + site kırılımı + son siparişleri (yalnız gerçekleşen). */
export async function getProductSalesDetail(tenantId: string, key: string, f: SalesFilter): Promise<ProductSalesDetail> {
  const where = sql.join([...orderConds(f), sql`${KEY} = ${key}`], sql` and `);
  return withTenant(tenantId, async (tx) => {
    const daily = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select to_char(${DAY}, 'YYYY-MM-DD') d, count(distinct o.id)::int orders, coalesce(sum(oi.quantity), 0)::int units,
        coalesce(sum(coalesce(oi.unit_price, 0) * oi.quantity), 0)::float8 revenue, coalesce(sum(oi.line_profit), 0)::float8 profit
      from order_items oi join orders o on o.id = oi.order_id where ${where} and ${REAL} group by 1 order by 1`));
    const byChannel = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select coalesce(max(c.name), max(o.channel_name), o.source::text) label, count(distinct o.id)::int orders,
        coalesce(sum(oi.quantity), 0)::int units, coalesce(sum(coalesce(oi.unit_price, 0) * oi.quantity), 0)::float8 revenue
      from order_items oi join orders o on o.id = oi.order_id left join channels c on c.id = o.channel_id
      where ${where} and ${REAL} group by coalesce(o.channel_id::text, o.source::text), o.source order by 4 desc`));
    const recent = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select o.id::text oid, coalesce(o.order_number, o.external_order_no) num, o.order_date, o.normalized_status::text st,
        coalesce(c.name, o.channel_name, o.source::text) ch, oi.quantity, coalesce(oi.unit_price, 0)::float8 up, oi.line_profit::float8 lp
      from order_items oi join orders o on o.id = oi.order_id left join channels c on c.id = o.channel_id
      where ${where} order by o.order_date desc nulls last limit 50`));
    return {
      daily: daily.map((r) => ({ day: String(r.d), orders: Number(r.orders) || 0, units: Number(r.units) || 0, revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0 })),
      byChannel: byChannel.map((r) => ({ label: String(r.label ?? "—"), orders: Number(r.orders) || 0, units: Number(r.units) || 0, revenue: Number(r.revenue) || 0 })),
      recent: recent.map((r) => ({
        orderId: String(r.oid), number: String(r.num ?? "—"), date: r.order_date ? new Date(r.order_date as string).toISOString() : null,
        status: String(r.st ?? ""), channel: (r.ch as string) ?? null, quantity: Number(r.quantity) || 0, unitPrice: Number(r.up) || 0,
        lineProfit: r.lp == null ? null : Number(r.lp),
      })),
    };
  });
}

/** Satış raporu için site listesi: siparişi olan + aktif e-ticaret kanalları (affiliate siteler hariç). */
export async function listSalesReportChannels(tenantId: string): Promise<{ id: string; name: string; type: string }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select c.id::text id, c.name, c.type::text type from channels c
      where c.purpose = 'store' and (c.status or exists (select 1 from orders o where o.channel_id = c.id))
      order by c.name`));
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), type: String(r.type) }));
  });
}

/** Bir kart için bekleyen rakip önerileri (Ürün Önerileri) — "fiyat takibine ekle" önce bunları kullanır. */
export async function listPendingSuggestionsForMsc(tenantId: string, mscId: string): Promise<{ id: string; targetId: string; url: string; compName: string | null; verdict: string }[]> {
  if (!isUuid(mscId)) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select id::text id, target_id::text target_id, url, coalesce(page_name, url_title) comp_name, verdict
      from competitor_suggestions where msc_id = ${mscId}::uuid and status = 'suggested'
      order by (verdict = 'accept') desc, score desc limit 20`));
    return rows.map((r) => ({ id: String(r.id), targetId: String(r.target_id), url: String(r.url), compName: (r.comp_name as string) ?? null, verdict: String(r.verdict) }));
  });
}

/** Dönemde satılan toplam kalem adedi (gerçekleşen siparişler). */
export async function salesUnitsTotal(tenantId: string, f: SalesFilter): Promise<number> {
  const where = sql.join(orderConds(f), sql` and `);
  return withTenant(tenantId, async (tx) => {
    const [r] = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select coalesce(sum(oi.quantity), 0)::int u from order_items oi join orders o on o.id = oi.order_id where ${where} and ${REAL}`));
    return Number(r?.u) || 0;
  });
}
