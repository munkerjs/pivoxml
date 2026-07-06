import { and, asc, desc, eq, ilike, lt, or, sql, count } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface ReconcileItemInput {
  wooId: number; wooName: string; sku: string; wooPrice: number | null; wooStock: number | null;
  matched: boolean; feedName: string | null; feedSku: string | null; costTry: number | null; listTry: number | null;
  marginPct: number | null; supplierCount: number;
}
export interface ReconcileItemRow {
  id: string; channelId: string; channelName?: string; wooId: number; wooName: string; sku: string;
  wooPrice: string | null; wooStock: number | null; matched: boolean; feedName: string | null;
  costTry: string | null; listTry: string | null; marginPct: string | null; supplierCount: number;
}
export interface ReconcileQuery { pageIndex: number; pageSize: number; search?: string; sort?: { id: string; desc: boolean } }
export interface ReconcileFilter { onlyMatched?: boolean; onlySiteOnly?: boolean; onlyLoss?: boolean }

/** Bir kanalın eski tarama satırlarını sil (yeni taramadan önce). */
export async function clearReconcileItems(tenantId: string, channelId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.channelReconcileItems).where(eq(schema.channelReconcileItems.channelId, channelId)));
}

export interface ReconcileAgg { total: number; matched: number; siteOnly: number; profitable: number; loss: number; avgMarginPct: number | null; medianMarginPct: number | null }
/** Saklanmış tarama satırlarından özet (medyan dahil) — tarama bitince finalize için. */
export async function getReconcileAgg(tenantId: string, channelId: string): Promise<ReconcileAgg> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select
        count(*)::int as total,
        count(*) filter (where matched)::int as matched,
        count(*) filter (where not matched)::int as site_only,
        count(*) filter (where margin_pct > 0)::int as profitable,
        count(*) filter (where margin_pct <= 0)::int as loss,
        avg(margin_pct) filter (where margin_pct is not null) as avg_margin,
        percentile_cont(0.5) within group (order by margin_pct) filter (where margin_pct is not null) as median_margin
      from channel_reconcile_items where channel_id = ${channelId}
    `);
    const list = (rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown[]);
    const r = (list as Record<string, unknown>[])[0] ?? {};
    return {
      total: Number(r.total ?? 0), matched: Number(r.matched ?? 0), siteOnly: Number(r.site_only ?? 0),
      profitable: Number(r.profitable ?? 0), loss: Number(r.loss ?? 0),
      avgMarginPct: r.avg_margin != null ? Number(r.avg_margin) : null,
      medianMarginPct: r.median_margin != null ? Number(r.median_margin) : null,
    };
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
    marginPct: r.marginPct != null ? r.marginPct.toFixed(2) : null, supplierCount: r.supplierCount,
  }))));
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const SORT_COL: Record<string, any> = {
  marginPct: schema.channelReconcileItems.marginPct,
  wooPrice: schema.channelReconcileItems.wooPrice,
  costTry: schema.channelReconcileItems.costTry,
  wooName: schema.channelReconcileItems.wooName,
};
/* eslint-enable @typescript-eslint/no-explicit-any */

function buildWhere(base: ReturnType<typeof and>, search?: string, filter?: ReconcileFilter) {
  const conds = base ? [base] : [];
  if (search) conds.push(or(ilike(schema.channelReconcileItems.wooName, `%${search}%`), ilike(schema.channelReconcileItems.sku, `%${search}%`))!);
  if (filter?.onlyMatched) conds.push(eq(schema.channelReconcileItems.matched, true));
  if (filter?.onlySiteOnly) conds.push(eq(schema.channelReconcileItems.matched, false));
  if (filter?.onlyLoss) conds.push(lt(schema.channelReconcileItems.marginPct, "0"));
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
      marginPct: schema.channelReconcileItems.marginPct, supplierCount: schema.channelReconcileItems.supplierCount,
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
      marginPct: schema.channelReconcileItems.marginPct, supplierCount: schema.channelReconcileItems.supplierCount,
    }).from(schema.channelReconcileItems)
      .leftJoin(schema.channels, eq(schema.channels.id, schema.channelReconcileItems.channelId))
      .where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as ReconcileItemRow[], total: Number(total) };
  });
}
