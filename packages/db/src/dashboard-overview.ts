// Genel Bakış (Kontrol Paneli) verileri: günün/dünün/ayın satış özeti, son 14 gün serisi, sipariş durum dağılımı,
// çok satanlar, kanal kırılımı, son siparişler ve ürün/kanal sayaçları. Gün sınırları İstanbul saatiyle.
// Ciro/kâr = gerçekleşen siparişler (Hazırlanıyor + Kargoda + Tamamlandı) — sipariş havuzuyla aynı tanım.
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const TZ = "Europe/Istanbul";
const DAY = sql.raw(`(o.order_date at time zone '${TZ}')::date`);
const TODAY = sql.raw(`(now() at time zone '${TZ}')::date`);
const REAL = sql.raw(`o.normalized_status in ('processing','shipped','delivered')`);
const rowsOf = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
const n = (v: unknown) => Number(v ?? 0) || 0;

export interface PeriodSales { revenue: number; profit: number; orders: number; realized: number; units: number }
export interface DashboardOverview {
  today: PeriodSales; yesterday: PeriodSales; month: PeriodSales; lastMonthSameDay: PeriodSales; week: PeriodSales;
  daily: { day: string; revenue: number; profit: number; orders: number }[];
  statusToday: Record<string, number>; status7d: Record<string, number>;
  topProducts: { key: string; mscId: string | null; name: string; image: string | null; qty: number; revenue: number; profit: number; orders: number }[];
  channels: { id: string | null; name: string; type: string; ordersToday: number; revenueToday: number; orders30: number; revenue30: number; profit30: number }[];
  recent: { id: string; number: string; customer: string | null; total: number; currency: string; status: string; source: string; channelName: string | null; channelId: string | null; date: string | null; readOnly: boolean }[];
  products: { published: number; outOfStock: number; lowStock: number };
  sites: { active: number; total: number; marketplaces: number; activeMarketplaces: number };
}

/** Bir dönem için ciro / kâr / sipariş / gerçekleşen sipariş — adlandırılmış sütunlar (p_rev, p_prof, p_ord, p_real). */
const period = (p: string, where: string) => sql.raw(`
  coalesce(sum(o.total_amount) filter (where o.normalized_status in ('processing','shipped','delivered') and ${where}), 0)::float8 ${p}_rev,
  coalesce(sum(o.profit_total) filter (where o.normalized_status in ('processing','shipped','delivered') and ${where}), 0)::float8 ${p}_prof,
  count(*) filter (where ${where})::int ${p}_ord,
  count(*) filter (where o.normalized_status in ('processing','shipped','delivered') and ${where})::int ${p}_real`);

export async function dashboardOverview(tenantId: string): Promise<DashboardOverview> {
  return withTenant(tenantId, async (tx) => {
    const d = `(o.order_date at time zone '${TZ}')::date`, t = `(now() at time zone '${TZ}')::date`;
    const W = {
      today: `${d} = ${t}`, yesterday: `${d} = ${t} - 1`, week: `${d} > ${t} - 7`,
      month: `${d} >= date_trunc('month', ${t})::date`,
      // Geçen ayın aynı gününe kadar (ay-içi kıyas için).
      lastMonthSameDay: `${d} >= (date_trunc('month', ${t}) - interval '1 month')::date and ${d} <= (${t} - interval '1 month')::date`,
    };
    const keys = Object.keys(W) as (keyof typeof W)[];
    const sel = sql.join(keys.map((k) => period(k, W[k])), sql`, `);
    const [agg] = rowsOf<Record<string, unknown>>(await tx.execute(sql`select ${sel} from orders o where o.order_date >= (date_trunc('month', ${TODAY}) - interval '1 month')`));
    const per = {} as Record<keyof typeof W, PeriodSales>;
    for (const k of keys) per[k] = { revenue: n(agg?.[`${k}_rev`]), profit: n(agg?.[`${k}_prof`]), orders: n(agg?.[`${k}_ord`]), realized: n(agg?.[`${k}_real`]), units: 0 };

    // Adet (bugün / 7 gün): kalemlerden.
    const [u] = rowsOf<{ today: number; week: number }>(await tx.execute(sql`select
        coalesce(sum(oi.quantity) filter (where ${DAY} = ${TODAY}), 0)::int as today,
        coalesce(sum(oi.quantity) filter (where ${DAY} > ${TODAY} - 7), 0)::int as week
      from order_items oi join orders o on o.id = oi.order_id where ${REAL} and o.order_date >= now() - interval '8 days'`));
    per.today.units = n(u?.today); per.week.units = n(u?.week);

    const daily = rowsOf<{ day: string; revenue: number; profit: number; orders: number }>(await tx.execute(sql`
      with days as (select generate_series(${TODAY} - 13, ${TODAY}, interval '1 day')::date as dd)
      select to_char(days.dd, 'YYYY-MM-DD') as day,
        coalesce(sum(o.total_amount) filter (where ${REAL}), 0)::float8 revenue,
        coalesce(sum(o.profit_total) filter (where ${REAL}), 0)::float8 profit,
        count(o.id)::int orders
      from days left join orders o on ${DAY} = days.dd and o.order_date >= now() - interval '15 days'
      group by days.dd order by days.dd`)).map((r) => ({ day: r.day, revenue: n(r.revenue), profit: n(r.profit), orders: n(r.orders) }));

    const stRows = rowsOf<{ s: string; today: number; week: number }>(await tx.execute(sql`select o.normalized_status::text s,
        count(*) filter (where ${DAY} = ${TODAY})::int as today, count(*)::int as week
      from orders o where ${DAY} > ${TODAY} - 7 and o.order_date >= now() - interval '8 days' group by 1`));
    const statusToday: Record<string, number> = {}, status7d: Record<string, number> = {};
    for (const r of stRows) { statusToday[r.s] = n(r.today); status7d[r.s] = n(r.week); }

    const topProducts = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select coalesce(oi.msc_id::text, nullif(oi.sku, ''), oi.product_name) k, (array_agg(oi.msc_id))[1]::text msc_id,
        coalesce(max(m.name), max(oi.product_name), max(oi.sku), '—') name,
        (array_agg(m.images->>0) filter (where m.images->>0 is not null))[1] image,
        sum(oi.quantity)::int qty, coalesce(sum(oi.quantity * oi.unit_price), 0)::float8 revenue,
        coalesce(sum(oi.line_profit), 0)::float8 profit, count(distinct o.id)::int orders
      from order_items oi join orders o on o.id = oi.order_id left join master_stock_cards m on m.id = oi.msc_id
      where ${REAL} and ${DAY} > ${TODAY} - 30 and o.order_date >= now() - interval '31 days'
      group by 1 order by qty desc, revenue desc limit 8`)).map((r) => ({
        key: String(r.k ?? ""), mscId: (r.msc_id as string) ?? null, name: String(r.name ?? "—"), image: (r.image as string) ?? null,
        qty: n(r.qty), revenue: n(r.revenue), profit: n(r.profit), orders: n(r.orders) }));

    const channels = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select o.channel_id::text id, coalesce(c.name, max(o.channel_name), o.source::text) name, coalesce(c.type::text, o.source::text) type,
        count(*) filter (where ${DAY} = ${TODAY})::int orders_today,
        coalesce(sum(o.total_amount) filter (where ${REAL} and ${DAY} = ${TODAY}), 0)::float8 revenue_today,
        count(*)::int orders30,
        coalesce(sum(o.total_amount) filter (where ${REAL}), 0)::float8 revenue30,
        coalesce(sum(o.profit_total) filter (where ${REAL}), 0)::float8 profit30
      from orders o left join channels c on c.id = o.channel_id
      where ${DAY} > ${TODAY} - 30 and o.order_date >= now() - interval '31 days'
      group by o.channel_id, c.name, c.type, o.source order by revenue30 desc limit 10`)).map((r) => ({
        id: (r.id as string) ?? null, name: String(r.name), type: String(r.type), ordersToday: n(r.orders_today), revenueToday: n(r.revenue_today),
        orders30: n(r.orders30), revenue30: n(r.revenue30), profit30: n(r.profit30) }));

    const recent = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select o.id, coalesce(o.order_number, o.external_order_no) num, o.customer_name, o.total_amount, o.currency, o.normalized_status::text st,
        o.source::text src, coalesce(c.name, o.channel_name) ch, o.channel_id::text chid, o.order_date, o.read_only
      from orders o left join channels c on c.id = o.channel_id order by o.order_date desc nulls last limit 8`)).map((r) => ({
        id: String(r.id), number: String(r.num), customer: (r.customer_name as string) ?? null, total: n(r.total_amount), currency: String(r.currency ?? "TRY"),
        status: String(r.st), source: String(r.src), channelName: (r.ch as string) ?? null, channelId: (r.chid as string) ?? null,
        date: r.order_date ? new Date(r.order_date as string).toISOString() : null, readOnly: !!r.read_only }));

    const [p] = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      with pub as (select m.id, m.stock, m.min_stock from master_stock_cards m
        where m.deleted_at is null and exists (select 1 from msc_publications p join channels c on c.id = p.channel_id
          where p.msc_id = m.id and p.status = 'published' and c.status = true and (p.woo_product_id is not null or p.external_sku <> '')))
      select (select count(*)::int from pub) published,
        (select count(*)::int from pub where coalesce(stock, 0) <= 0) out_of_stock,
        (select count(*)::int from pub where coalesce(stock, 0) > 0 and min_stock is not null and stock <= min_stock) low_stock`));
    const [s] = rowsOf<Record<string, unknown>>(await tx.execute(sql`select
        count(*) filter (where type in ('woocommerce','smartstore') and status)::int active,
        count(*) filter (where type in ('woocommerce','smartstore'))::int total,
        count(*) filter (where type not in ('woocommerce','smartstore'))::int mps,
        count(*) filter (where type not in ('woocommerce','smartstore') and status)::int active_mps
      from channels where purpose = 'store'`));

    return {
      ...per, daily, statusToday, status7d, topProducts, channels, recent,
      products: { published: n(p?.published), outOfStock: n(p?.out_of_stock), lowStock: n(p?.low_stock) },
      sites: { active: n(s?.active), total: n(s?.total), marketplaces: n(s?.mps), activeMarketplaces: n(s?.active_mps) },
    };
  });
}

// ── Tedarikçi (XML) hareketleri: havuza yeni gelen / stoğa dönen / feed'den kalkan ürünler ─────────────────────
export type FeedMoveKind = "new" | "restock" | "removed";
export interface FeedMoveItem {
  id: string; kind: FeedMoveKind; name: string; sku: string | null; image: string | null; price: number | null; currency: string | null;
  stock: number | null; feedName: string | null; at: string; mscId: string | null; published: boolean;
}
export interface FeedMovements {
  /** Dönem sayaçları: bugün (İstanbul günü), son 7 gün, son 30 gün. */
  counts: Record<FeedMoveKind, { today: number; d7: number; d30: number }>;
  daily: { day: string; new: number; restock: number; removed: number }[];
  items: FeedMoveItem[];
}

/** Genel Bakış "Tedarikçi Hareketleri" kartı. Stoğa dönen = son 31 gün geçmişinde stok ≤0 → >0 geçişi. */
export async function feedMovements(tenantId: string): Promise<FeedMovements> {
  return withTenant(tenantId, async (tx) => {
    const LOCAL = (col: string) => `(${col} at time zone '${TZ}')::date`;
    const t = `(now() at time zone '${TZ}')::date`;
    const per = (col: string, name: string) => sql.raw(`
      count(*) filter (where ${LOCAL(col)} = ${t})::int ${name}_today,
      count(*) filter (where ${LOCAL(col)} > ${t} - 7)::int ${name}_d7,
      count(*) filter (where ${LOCAL(col)} > ${t} - 30)::int ${name}_d30`);
    const [nr] = rowsOf<Record<string, unknown>>(await tx.execute(sql`select
        (select row_to_json(x) from (select ${per("fp.created_at", "n")} from feed_products fp where fp.created_at >= now() - interval '31 days') x) n,
        (select row_to_json(x) from (select ${per("fp.removed_at", "r")} from feed_products fp where fp.removed_at >= now() - interval '31 days') x) r`));
    const nj = (nr?.n ?? {}) as Record<string, number>, rj = (nr?.r ?? {}) as Record<string, number>;

    // Stoğa dönüş olayları (ürün başına gün içindeki son geçiş): bir kez çekilir, sayaç/seri/liste JS'te.
    const ev = rowsOf<{ pid: string; at_: string; dd: string }>(await tx.execute(sql.raw(`
      select distinct on (h.product_id, ${LOCAL("h.recorded_at")}) h.product_id::text pid, h.recorded_at at_,
        to_char(${LOCAL("h.recorded_at")}, 'YYYY-MM-DD') dd
      from (select product_id, recorded_at, stock, lag(stock) over (partition by product_id order by recorded_at) prev
            from feed_product_history where recorded_at >= now() - interval '31 days') h
      where h.stock > 0 and h.prev <= 0 order by h.product_id, ${LOCAL("h.recorded_at")}, h.recorded_at desc`)));
    const [{ today: todayStr }] = rowsOf<{ today: string }>(await tx.execute(sql.raw(`select to_char(${t}, 'YYYY-MM-DD') today`)));
    const dayMinus = (k: number) => { const d = new Date(todayStr + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
    const d7 = dayMinus(6), d30 = dayMinus(29);
    const distinct = (pred: (e: (typeof ev)[number]) => boolean) => new Set(ev.filter(pred).map((e) => e.pid)).size;
    const rs = { today: distinct((e) => e.dd === todayStr), d7: distinct((e) => e.dd >= d7), d30: distinct((e) => e.dd >= d30) };
    const restockByDay = new Map<string, number>();
    for (const e of ev) restockByDay.set(e.dd, (restockByDay.get(e.dd) ?? 0) + 1);

    const daily = rowsOf<{ day: string; n: number; rm: number }>(await tx.execute(sql`
      with days as (select generate_series(${sql.raw(t)} - 13, ${sql.raw(t)}, interval '1 day')::date dd),
      n as (select ${sql.raw(LOCAL("created_at"))} dd, count(*)::int c from feed_products where created_at >= now() - interval '15 days' group by 1),
      rm as (select ${sql.raw(LOCAL("removed_at"))} dd, count(*)::int c from feed_products where removed_at >= now() - interval '15 days' group by 1)
      select to_char(days.dd, 'YYYY-MM-DD') as day, coalesce(n.c, 0) n, coalesce(rm.c, 0) rm
      from days left join n on n.dd = days.dd left join rm on rm.dd = days.dd order by days.dd`));

    const itemCols = sql.raw(`fp.id, fp.name, fp.sku, fp.images->>0 image, fp.price::float8 price, fp.currency, fp.stock, sf.name feed_name,
      (select m.id::text from master_stock_cards m where m.source_feed_product_id = fp.id and m.deleted_at is null limit 1) msc_id,
      exists (select 1 from master_stock_cards m join msc_publications p on p.msc_id = m.id
        where m.source_feed_product_id = fp.id and m.deleted_at is null and p.status = 'published') published`);
    const lastRestock = [...ev].sort((x, y) => (x.at_ < y.at_ ? 1 : -1)).filter((e, i, arr) => arr.findIndex((o) => o.pid === e.pid) === i).slice(0, 8);
    const restockAt = new Map(lastRestock.map((e) => [e.pid, e.at_]));
    const restockIds = lastRestock.map((e) => e.pid);
    const items = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      (select 'new' kind, fp.created_at at_, ${itemCols} from feed_products fp left join supplier_feeds sf on sf.id = fp.feed_id
        where fp.created_at >= now() - interval '31 days' order by fp.created_at desc limit 8)
      union all
      (select 'removed', fp.removed_at, ${itemCols} from feed_products fp left join supplier_feeds sf on sf.id = fp.feed_id
        where fp.removed_at >= now() - interval '31 days' order by fp.removed_at desc limit 8)
      union all
      (select 'restock', fp.updated_at, ${itemCols} from feed_products fp left join supplier_feeds sf on sf.id = fp.feed_id
        where fp.id = any(${`{${restockIds.join(",")}}`}::uuid[]))`)).map((r) => ({
        id: String(r.id), kind: r.kind as FeedMoveKind, name: String(r.name || r.sku || "—"), sku: (r.sku as string) ?? null,
        image: (r.image as string) ?? null, price: r.price == null ? null : n(r.price), currency: (r.currency as string) ?? null,
        stock: r.stock == null ? null : n(r.stock), feedName: (r.feed_name as string) ?? null,
        at: new Date((r.kind === "restock" ? restockAt.get(String(r.id)) : r.at_) as string).toISOString(),
        mscId: (r.msc_id as string) ?? null, published: !!r.published }))
      .sort((x, y) => (x.at < y.at ? 1 : -1));

    const c = (j: Record<string, number>, p: string) => ({ today: n(j[`${p}_today`]), d7: n(j[`${p}_d7`]), d30: n(j[`${p}_d30`]) });
    return {
      counts: { new: c(nj, "n"), removed: c(rj, "r"), restock: rs },
      daily: daily.map((d) => ({ day: d.day, new: n(d.n), restock: restockByDay.get(d.day) ?? 0, removed: n(d.rm) })),
      items,
    };
  });
}
