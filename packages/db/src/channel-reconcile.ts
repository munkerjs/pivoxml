import { and, asc, desc, eq, gt, gte, ilike, isNotNull, lt, lte, or, sql, count } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

// Eşik değerleri: "düşük/kârsız" = marj [0,5) ; "şüpheli" = marj >%500 veya net maliyet ≈ 0 (bozuk eşleşme).
export const RECONCILE_LOW_MARGIN = 5;
export const RECONCILE_SUSPICIOUS_MARGIN = 500;

export interface ReconcileItemInput {
  wooId: number; wooName: string; sku: string; wooPrice: number | null; wooStock: number | null;
  matched: boolean; feedName: string | null; feedSku: string | null; costTry: number | null; listTry: number | null;
  marginPct: number | null; feedMarginPct: number | null; proposedPrice: number | null; supplierCount: number;
}
export interface ReconcileItemRow {
  id: string; channelId: string; channelName?: string; wooId: number; wooName: string; sku: string;
  wooPrice: string | null; wooStock: number | null; matched: boolean; feedName: string | null;
  costTry: string | null; listTry: string | null; marginPct: string | null;
  feedMarginPct: string | null; proposedPrice: string | null;
  adoptedMscId: string | null; supplierCount: number;
}
export interface ReconcileQuery { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } }
export interface ReconcileFilter { onlyMatched?: boolean; onlySiteOnly?: boolean; onlyLoss?: boolean; onlyLowMargin?: boolean; onlySuspicious?: boolean; onlyAdopted?: boolean }

/** Bir kanalın eski tarama satırlarını sil (yeni taramadan önce). */
export async function clearReconcileItems(tenantId: string, channelId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.channelReconcileItems).where(eq(schema.channelReconcileItems.channelId, channelId)));
}

export interface ReconcileAgg { total: number; matched: number; siteOnly: number; profitable: number; breakeven: number; loss: number; suspicious: number; avgMarginPct: number | null; medianMarginPct: number | null }
/** Saklanmış tarama satırlarından özet (medyan dahil) — tarama bitince finalize için.
 * profitable = marj ≥%5 (sağlıklı) · breakeven = [0,5) kârsız/düşük · loss = marj <0 zararına · suspicious = >%500 veya maliyet≈0.
 * avg, şüpheli aşırı-değerler (>%500) hariç hesaplanır → temsili kalır (medyan zaten dayanıklı). */
export async function getReconcileAgg(tenantId: string, channelId: string): Promise<ReconcileAgg> {
  const LOW = RECONCILE_LOW_MARGIN, SUS = RECONCILE_SUSPICIOUS_MARGIN;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select
        count(*)::int as total,
        count(*) filter (where matched)::int as matched,
        count(*) filter (where not matched)::int as site_only,
        count(*) filter (where margin_pct >= ${LOW})::int as profitable,
        count(*) filter (where matched and margin_pct >= 0 and margin_pct < ${LOW})::int as breakeven,
        count(*) filter (where margin_pct < 0)::int as loss,
        count(*) filter (where matched and (margin_pct > ${SUS} or coalesce(cost_try,0) <= 0.01))::int as suspicious,
        avg(margin_pct) filter (where margin_pct is not null and margin_pct <= ${SUS}) as avg_margin,
        percentile_cont(0.5) within group (order by margin_pct) filter (where margin_pct is not null) as median_margin
      from channel_reconcile_items where channel_id = ${channelId}
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown[]);
    const r = (list as Record<string, unknown>[])[0] ?? {};
    return {
      total: Number(r.total ?? 0), matched: Number(r.matched ?? 0), siteOnly: Number(r.site_only ?? 0),
      profitable: Number(r.profitable ?? 0), breakeven: Number(r.breakeven ?? 0), loss: Number(r.loss ?? 0),
      suspicious: Number(r.suspicious ?? 0),
      avgMarginPct: r.avg_margin != null ? Number(r.avg_margin) : null,
      medianMarginPct: r.median_margin != null ? Number(r.median_margin) : null,
    };
  });
}

/**
 * Son taramayı SİTEYE DOKUNMADAN havuzdan yeniden hesaplar: saklanan Woo satırlarının (sku, woo_price)
 * üzerine feed_products'tan güncel net maliyet / marj / önerilen fiyatı yazar. Woo isteği YOK —
 * geliştirme/iyileştirmeler son tarama üzerinden yapılabilir, site yorulmaz.
 * targetMargin: feed/tedarikçide varsayılan kâr marjı yoksa önerilen fiyat için yedek marj (%).
 */
export async function recomputeReconcileFromPool(tenantId: string, channelId: string, targetMargin?: number | null): Promise<void> {
  const tm = targetMargin != null && Number.isFinite(targetMargin) ? targetMargin : null;
  await withTenant(tenantId, async (tx) => {
    // 1) Havuzda eşleşenler: en ucuz kaynağın net maliyeti + feed/tedarikçi marjı (bulkCreateMscFromProducts önceliği).
    await tx.execute(sql`
      with fm as (
        select p.match_value as key,
               min(nc.net_cost) as cost,
               min(p.price_converted) as list,
               count(distinct p.supplier_id)::int as sup_count,
               (array_agg(p.name order by nc.net_cost nulls last))[1] as feed_name,
               (array_agg(p.sku order by nc.net_cost nulls last))[1] as feed_sku,
               (array_agg(coalesce(sf.default_profit_margin, sup.default_profit_margin) order by nc.net_cost nulls last))[1] as fmargin
        from feed_products p
        left join supplier_feeds sf on sf.id = p.feed_id
        left join suppliers sup on sup.id = p.supplier_id
        cross join lateral (select p.price_converted
          * (1 - coalesce(p.discount1,0)/100) * (1 - coalesce(p.discount2,0)/100)
          * (1 - coalesce(p.discount3,0)/100) * (1 - coalesce(p.discount4,0)/100)
          * (1 - coalesce(p.discount5,0)/100) as net_cost) nc
        where p.status = true
          and p.match_value in (select distinct sku from channel_reconcile_items where channel_id = ${channelId} and sku <> '')
        group by p.match_value
      )
      update channel_reconcile_items c set
        matched = true,
        feed_name = fm.feed_name,
        feed_sku = fm.feed_sku,
        cost_try = fm.cost,
        list_try = fm.list,
        supplier_count = fm.sup_count,
        margin_pct = case when fm.cost > 0 and c.woo_price is not null then round(((c.woo_price - fm.cost) / fm.cost) * 100, 2) end,
        feed_margin_pct = coalesce(fm.fmargin, ${tm}::numeric),
        proposed_price = case when fm.cost is not null and coalesce(fm.fmargin, ${tm}::numeric) is not null
                              then fm.cost * (1 + coalesce(fm.fmargin, ${tm}::numeric) / 100) end
      from fm
      where c.channel_id = ${channelId} and c.sku = fm.key
    `);
    // 2) Havuzda (artık) olmayanlar: eşleşme alanlarını temizle.
    await tx.execute(sql`
      update channel_reconcile_items c set
        matched = false, feed_name = null, feed_sku = null, cost_try = null, list_try = null,
        margin_pct = null, feed_margin_pct = null, proposed_price = null, supplier_count = 0
      where c.channel_id = ${channelId}
        and (c.sku = '' or not exists (
          select 1 from feed_products p where p.status = true and p.match_value = c.sku
        ))
    `);
  });
}

/** Tarama satırlarını topluca ekle (worker parça parça çağırır). */
export async function insertReconcileItems(tenantId: string, channelId: string, rows: ReconcileItemInput[]): Promise<void> {
  if (rows.length === 0) return;
  await withTenant(tenantId, (tx) => tx.insert(schema.channelReconcileItems).values(rows.map((r) => ({
    tenantId, channelId, wooId: r.wooId, wooName: r.wooName, sku: r.sku,
    wooPrice: r.wooPrice != null ? String(r.wooPrice) : null, wooStock: r.wooStock,
    matched: r.matched, feedName: r.feedName, feedSku: r.feedSku,
    costTry: r.costTry != null ? String(r.costTry) : null, listTry: r.listTry != null ? String(r.listTry) : null,
    marginPct: r.marginPct != null ? r.marginPct.toFixed(2) : null,
    feedMarginPct: r.feedMarginPct != null ? r.feedMarginPct.toFixed(2) : null,
    proposedPrice: r.proposedPrice != null ? String(r.proposedPrice) : null,
    supplierCount: r.supplierCount,
  }))));
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const SORT_COL: Record<string, any> = {
  marginPct: schema.channelReconcileItems.marginPct,
  wooPrice: schema.channelReconcileItems.wooPrice,
  costTry: schema.channelReconcileItems.costTry,
  proposedPrice: schema.channelReconcileItems.proposedPrice,
  wooName: schema.channelReconcileItems.wooName,
  profit: sql`(${schema.channelReconcileItems.wooPrice} - ${schema.channelReconcileItems.costTry})`,
};
/* eslint-enable @typescript-eslint/no-explicit-any */

function buildWhere(base: ReturnType<typeof and>, search?: string, filter?: ReconcileFilter) {
  const c = schema.channelReconcileItems;
  const conds = base ? [base] : [];
  if (search) conds.push(or(ilike(c.wooName, `%${search}%`), ilike(c.sku, `%${search}%`))!);
  if (filter?.onlyMatched) conds.push(eq(c.matched, true));
  if (filter?.onlySiteOnly) conds.push(eq(c.matched, false));
  if (filter?.onlyLoss) conds.push(lt(c.marginPct, "0"));
  if (filter?.onlyLowMargin) conds.push(and(eq(c.matched, true), gte(c.marginPct, "0"), lt(c.marginPct, String(RECONCILE_LOW_MARGIN)))!);
  if (filter?.onlySuspicious) conds.push(and(eq(c.matched, true), or(gt(c.marginPct, String(RECONCILE_SUSPICIOUS_MARGIN)), lte(c.costTry, "0.01")))!);
  if (filter?.onlyAdopted) conds.push(isNotNull(c.adoptedMscId));
  return conds.length ? and(...conds) : undefined;
}

/** Bir kanalın tarama satırları — sayfalı grid. */
export async function listReconcileItemsPage(tenantId: string, channelId: string, q: ReconcileQuery, filter?: ReconcileFilter): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = buildWhere(eq(schema.channelReconcileItems.channelId, channelId), q.search, filter);
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.channelReconcileItems).where(where);
    const sortCol = q.sort ? SORT_COL[q.sort.id] : undefined;
    const order = sortCol ? (q.sort!.desc ? desc(sortCol) : asc(sortCol)) : asc(schema.channelReconcileItems.marginPct);
    const rows = await tx.select({
      id: schema.channelReconcileItems.id, channelId: schema.channelReconcileItems.channelId,
      wooId: schema.channelReconcileItems.wooId, wooName: schema.channelReconcileItems.wooName, sku: schema.channelReconcileItems.sku,
      wooPrice: schema.channelReconcileItems.wooPrice, wooStock: schema.channelReconcileItems.wooStock, matched: schema.channelReconcileItems.matched,
      feedName: schema.channelReconcileItems.feedName, costTry: schema.channelReconcileItems.costTry, listTry: schema.channelReconcileItems.listTry,
      marginPct: schema.channelReconcileItems.marginPct,
      feedMarginPct: schema.channelReconcileItems.feedMarginPct, proposedPrice: schema.channelReconcileItems.proposedPrice,
      adoptedMscId: schema.channelReconcileItems.adoptedMscId,
      supplierCount: schema.channelReconcileItems.supplierCount,
    }).from(schema.channelReconcileItems).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as ReconcileItemRow[], total: Number(total) };
  });
}

/** Tüm kanalların tarama satırları (rapor: sitede-var-havuzda-yok / zararına-satılan) — kanal adıyla. */
export async function listReconcileItemsForTenant(tenantId: string, q: ReconcileQuery, filter: ReconcileFilter): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where = buildWhere(undefined, q.search, filter);
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.channelReconcileItems).where(where);
    const sortCol = q.sort ? SORT_COL[q.sort.id] : undefined;
    const order = sortCol ? (q.sort!.desc ? desc(sortCol) : asc(sortCol)) : asc(schema.channelReconcileItems.marginPct);
    const rows = await tx.select({
      id: schema.channelReconcileItems.id, channelId: schema.channelReconcileItems.channelId, channelName: schema.channels.name,
      wooId: schema.channelReconcileItems.wooId, wooName: schema.channelReconcileItems.wooName, sku: schema.channelReconcileItems.sku,
      wooPrice: schema.channelReconcileItems.wooPrice, wooStock: schema.channelReconcileItems.wooStock, matched: schema.channelReconcileItems.matched,
      feedName: schema.channelReconcileItems.feedName, costTry: schema.channelReconcileItems.costTry, listTry: schema.channelReconcileItems.listTry,
      marginPct: schema.channelReconcileItems.marginPct,
      feedMarginPct: schema.channelReconcileItems.feedMarginPct, proposedPrice: schema.channelReconcileItems.proposedPrice,
      adoptedMscId: schema.channelReconcileItems.adoptedMscId,
      supplierCount: schema.channelReconcileItems.supplierCount,
    }).from(schema.channelReconcileItems)
      .leftJoin(schema.channels, eq(schema.channels.id, schema.channelReconcileItems.channelId))
      .where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as ReconcileItemRow[], total: Number(total) };
  });
}
