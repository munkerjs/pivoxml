import { and, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { sellabilityScoreSql, type OpportunityWeights, type OppMarginType } from "./opportunities";

export type AnalysisVerdict = "sellable" | "uncertain" | "not_recommended";

export interface AnalysisRunRow {
  id: string; trigger: string; status: string; scope: string;
  productCount: number; doneCount: number; sellableCount: number; uncertainCount: number; avoidCount: number;
  errorMessage: string | null; startedAt: Date; finishedAt: Date | null;
}
export interface AnalysisItemRow {
  id: string; feedProductId: string | null; name: string; brand: string | null; category: string | null;
  priceConverted: string | null; stock: number | null; image: string | null; score: number | null;
  verdict: string; reason: string;
}
/** Worker'a beslenecek havuz ürünü metadata'sı (analiz batch'i için). */
export interface AnalysisPoolProduct {
  id: string; name: string | null; brand: string | null; category: string | null;
  priceConverted: string | null; stock: number | null; image: string | null; score: number;
}

export async function createAnalysisRun(tenantId: string, input: { trigger: string; scope: string; productCount: number }): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.productAnalysisRuns)
      .values({ tenantId, trigger: input.trigger, scope: input.scope, productCount: input.productCount, status: "running" })
      .returning({ id: schema.productAnalysisRuns.id });
    return r.id;
  });
}

/** Bir batch işlenince ilerleme + kova sayaçlarını ARTIR (canlı ilerleme). */
export async function bumpAnalysisRunProgress(tenantId: string, runId: string, d: { done: number; sellable: number; uncertain: number; avoid: number }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.productAnalysisRuns).set({
    doneCount: sql`${schema.productAnalysisRuns.doneCount} + ${d.done}`,
    sellableCount: sql`${schema.productAnalysisRuns.sellableCount} + ${d.sellable}`,
    uncertainCount: sql`${schema.productAnalysisRuns.uncertainCount} + ${d.uncertain}`,
    avoidCount: sql`${schema.productAnalysisRuns.avoidCount} + ${d.avoid}`,
  }).where(eq(schema.productAnalysisRuns.id, runId)));
}

export async function insertAnalysisItems(tenantId: string, runId: string, rows: Omit<AnalysisItemRow, "id">[]): Promise<void> {
  if (rows.length === 0) return;
  await withTenant(tenantId, (tx) => tx.insert(schema.productAnalysisItems).values(rows.map((r) => ({
    tenantId, runId, feedProductId: r.feedProductId, name: r.name, brand: r.brand, category: r.category,
    priceConverted: r.priceConverted, stock: r.stock, image: r.image, score: r.score, verdict: r.verdict, reason: r.reason,
  }))));
}

export async function finishAnalysisRun(tenantId: string, runId: string, patch: { status: string; errorMessage?: string }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.productAnalysisRuns).set({
    status: patch.status, errorMessage: patch.errorMessage ?? null, finishedAt: new Date(),
  }).where(eq(schema.productAnalysisRuns.id, runId)));
}

export async function listAnalysisRuns(tenantId: string, limit = 30): Promise<AnalysisRunRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.productAnalysisRuns.id, trigger: schema.productAnalysisRuns.trigger, status: schema.productAnalysisRuns.status,
      scope: schema.productAnalysisRuns.scope, productCount: schema.productAnalysisRuns.productCount, doneCount: schema.productAnalysisRuns.doneCount,
      sellableCount: schema.productAnalysisRuns.sellableCount, uncertainCount: schema.productAnalysisRuns.uncertainCount, avoidCount: schema.productAnalysisRuns.avoidCount,
      errorMessage: schema.productAnalysisRuns.errorMessage, startedAt: schema.productAnalysisRuns.startedAt, finishedAt: schema.productAnalysisRuns.finishedAt,
    }).from(schema.productAnalysisRuns).orderBy(desc(schema.productAnalysisRuns.startedAt)).limit(limit);
    return rows as AnalysisRunRow[];
  });
}

export async function getAnalysisRun(tenantId: string, runId: string): Promise<AnalysisRunRow | null> {
  const rows = await listAnalysisRuns(tenantId, 200);
  return rows.find((r) => r.id === runId) ?? null;
}

export interface AnalysisItemsQuery {
  runId: string; pageIndex: number; pageSize: number;
  verdict?: string; category?: string; brand?: string; search?: string;
  sort?: { id: string; desc: boolean };
}
export async function listAnalysisItemsPage(tenantId: string, q: AnalysisItemsQuery): Promise<{ rows: AnalysisItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const it = schema.productAnalysisItems;
    const conds: SQL[] = [eq(it.runId, q.runId)];
    if (q.verdict) conds.push(eq(it.verdict, q.verdict));
    if (q.category) conds.push(eq(it.category, q.category));
    if (q.brand) conds.push(eq(it.brand, q.brand));
    if (q.search) conds.push(sql`${it.name} ILIKE ${"%" + q.search + "%"}`);
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: sql<number>`count(*)::int` }).from(it).where(where);
    const orderExpr = q.sort?.id === "name" ? it.name
      : q.sort?.id === "priceConverted" ? it.priceConverted
      : q.sort?.id === "stock" ? it.stock
      : q.sort?.id === "verdict" ? it.verdict
      : it.score;
    const orderBy = q.sort && !q.sort.desc ? sql`${orderExpr} asc nulls last` : sql`${orderExpr} desc nulls last`;
    const rows = await tx.select({
      id: it.id, feedProductId: it.feedProductId, name: it.name, brand: it.brand, category: it.category,
      priceConverted: it.priceConverted, stock: it.stock, image: it.image, score: it.score, verdict: it.verdict, reason: it.reason,
    }).from(it).where(where).orderBy(orderBy).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as AnalysisItemRow[], total };
  });
}

/** Bir çalıştırmadaki kategori + marka seçenekleri (grid filtresi için). */
export async function getAnalysisItemFacets(tenantId: string, runId: string): Promise<{ categories: string[]; brands: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const it = schema.productAnalysisItems;
    const cats = await tx.selectDistinct({ v: it.category }).from(it).where(and(eq(it.runId, runId), ne(it.category, sql`''`)));
    const brs = await tx.selectDistinct({ v: it.brand }).from(it).where(and(eq(it.runId, runId), ne(it.brand, sql`''`)));
    const clean = (rows: { v: string | null }[]) => rows.map((r) => r.v).filter((v): v is string => !!v && v.trim() !== "").sort((a, b) => a.localeCompare(b, "tr")).slice(0, 500);
    return { categories: clean(cats), brands: clean(brs) };
  });
}

/** Analiz edilecek "işlenmemiş havuz" ürünleri — skora göre en iyiden başlayarak (kapsamlı). */
export async function listPoolProductsForAnalysis(
  tenantId: string,
  opts: { weights: OpportunityWeights; marginType: OppMarginType; marginValue: number; category?: string; limit: number },
): Promise<AnalysisPoolProduct[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const scoreExpr = sellabilityScoreSql(opts.weights, opts.marginType, opts.marginValue, false);
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    ];
    if (opts.category) conds.push(sql`coalesce(${p.category},'') = ${opts.category}`);
    const rows = await tx.select({
      id: p.id, name: p.name, brand: p.brand, category: p.category,
      priceConverted: p.priceConverted, stock: p.stock, images: p.images, score: scoreExpr,
    }).from(p).where(and(...conds)).orderBy(sql`${scoreExpr} desc`).limit(opts.limit);
    return rows.map((r) => ({
      id: r.id, name: r.name, brand: r.brand, category: r.category, priceConverted: r.priceConverted,
      stock: r.stock, image: Array.isArray(r.images) && r.images.length ? String(r.images[0]) : null, score: Number(r.score) || 0,
    }));
  });
}

/** Analiz kapsamı için işlenmemiş havuz ürün adedi (kategoriye göre) — "Başlat" dialogunda gösterilir. */
export async function countUnanalyzedPoolProducts(tenantId: string, opts: { category?: string }): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    ];
    if (opts.category) conds.push(sql`coalesce(${p.category},'') = ${opts.category}`);
    const [{ value }] = await tx.select({ value: sql<number>`count(*)::int` }).from(p).where(and(...conds));
    return value;
  });
}
