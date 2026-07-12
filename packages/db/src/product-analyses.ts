import { and, asc, desc, eq, ilike, isNotNull, or, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { AnalysisResult } from "./schema/product-analyses";

export type { AnalysisResult } from "./schema/product-analyses";

export interface AnalysisRow {
  id: string; tenantId: string; mscId: string | null; feedProductId: string | null;
  result: AnalysisResult; model: string | null; createdAt: Date; updatedAt: Date;
}

export interface SaveAnalysisInput {
  mscId?: string | null; feedProductId?: string | null; result: AnalysisResult; model?: string | null;
}

/** Analizi kaydeder/günceller. Aynı feedProductId (varsa) veya mscId'ye çakışırsa günceller; iki id'yi de doldurur. */
export async function saveAnalysis(tenantId: string, input: SaveAnalysisInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.productAnalyses;
    // Var olan kaydı feedProductId veya mscId ile bul.
    let existing: { id: string } | undefined;
    if (input.feedProductId) {
      [existing] = await tx.select({ id: a.id }).from(a).where(eq(a.feedProductId, input.feedProductId)).limit(1);
    }
    if (!existing && input.mscId) {
      [existing] = await tx.select({ id: a.id }).from(a).where(eq(a.mscId, input.mscId)).limit(1);
    }
    if (existing) {
      await tx.update(a).set({
        result: input.result, model: input.model ?? null,
        mscId: input.mscId ?? undefined, feedProductId: input.feedProductId ?? undefined,
        updatedAt: new Date(),
      }).where(eq(a.id, existing.id));
      return { id: existing.id };
    }
    const [row] = await tx.insert(a).values({
      tenantId, mscId: input.mscId ?? null, feedProductId: input.feedProductId ?? null,
      result: input.result, model: input.model ?? null,
    }).returning({ id: a.id });
    return { id: row.id };
  });
}

/** MSC için analizi getirir: kaynak feed ürünü varsa onunla (paylaşımlı), yoksa msc_id ile. */
export async function getAnalysisForMsc(tenantId: string, mscId: string, feedProductId: string | null): Promise<AnalysisRow | null> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.productAnalyses;
    if (feedProductId) {
      const [byFeed] = await tx.select().from(a).where(eq(a.feedProductId, feedProductId)).limit(1);
      if (byFeed) return byFeed as AnalysisRow;
    }
    const [byMsc] = await tx.select().from(a).where(eq(a.mscId, mscId)).limit(1);
    return (byMsc as AnalysisRow) ?? null;
  });
}

/** Feed ürünü (Bekleme Havuzu) için analizi getirir. */
export async function getAnalysisForFeedProduct(tenantId: string, feedProductId: string): Promise<AnalysisRow | null> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.productAnalyses;
    const [row] = await tx.select().from(a).where(eq(a.feedProductId, feedProductId)).limit(1);
    return (row as AnalysisRow) ?? null;
  });
}

export interface AnalysisListRow {
  id: string; mscId: string | null; feedProductId: string | null;
  productName: string | null; category: string | null; model: string | null;
  createdAt: string; sector: string | null; summary: string | null; keywordCount: number;
  result: AnalysisResult;
}

export interface AnalysisListQuery {
  search?: string;
  sort?: { id: string; desc: boolean };
  pageIndex: number; pageSize: number;
}

/** Tek analiz kaydını ürün adıyla (MSC → feed) getirir — analiz detay sayfası için. */
export async function getAnalysisDetailById(tenantId: string, id: string): Promise<AnalysisListRow | null> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.productAnalyses;
    const msc = schema.masterStockCards;
    const feed = schema.feedProducts;
    const nameExpr = sql<string | null>`coalesce(${msc.name}, ${feed.name})`;
    const catExpr = sql<string | null>`coalesce(${msc.category}, ${feed.category})`;
    const [r] = await tx.select({
      id: a.id, mscId: a.mscId, feedProductId: a.feedProductId,
      productName: nameExpr, category: catExpr, model: a.model, createdAt: a.createdAt, result: a.result,
    })
      .from(a)
      .leftJoin(msc, eq(a.mscId, msc.id))
      .leftJoin(feed, eq(a.feedProductId, feed.id))
      .where(and(eq(a.tenantId, tenantId), eq(a.id, id)))
      .limit(1);
    if (!r) return null;
    const res = r.result as AnalysisResult;
    return {
      id: r.id, mscId: r.mscId, feedProductId: r.feedProductId,
      productName: r.productName, category: r.category, model: r.model,
      createdAt: r.createdAt.toISOString(),
      sector: res?.sector ? String(res.sector).slice(0, 120) : null,
      summary: res?.summary ?? null,
      keywordCount: Array.isArray(res?.keywords) ? res.keywords.length : 0,
      result: res,
    };
  });
}

/** Tüm ürün analizlerini ürün adıyla (MSC → feed) birleştirip sayfalar (grid için). */
export async function listAnalysesPage(tenantId: string, q: AnalysisListQuery): Promise<{ rows: AnalysisListRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.productAnalyses;
    const msc = schema.masterStockCards;
    const feed = schema.feedProducts;
    const nameExpr = sql<string | null>`coalesce(${msc.name}, ${feed.name})`;
    const catExpr = sql<string | null>`coalesce(${msc.category}, ${feed.category})`;

    const conds = [eq(a.tenantId, tenantId)];
    const s = (q.search ?? "").trim();
    if (s) {
      const like = `%${s}%`;
      conds.push(or(ilike(msc.name, like), ilike(feed.name, like), ilike(catExpr, like))!);
    }
    const where = and(...conds);

    const sortMap: Record<string, ReturnType<typeof sql> | typeof a.createdAt | typeof a.model> = {
      name: nameExpr as unknown as ReturnType<typeof sql>,
      model: a.model, createdAt: a.createdAt, category: catExpr as unknown as ReturnType<typeof sql>,
    };
    const sortCol = (q.sort && sortMap[q.sort.id]) ? sortMap[q.sort.id] : a.createdAt;
    const orderBy = q.sort?.desc === false ? asc(sortCol as never) : desc(sortCol as never);

    const rows = await tx.select({
      id: a.id, mscId: a.mscId, feedProductId: a.feedProductId,
      productName: nameExpr, category: catExpr, model: a.model, createdAt: a.createdAt, result: a.result,
    })
      .from(a)
      .leftJoin(msc, eq(a.mscId, msc.id))
      .leftJoin(feed, eq(a.feedProductId, feed.id))
      .where(where)
      .orderBy(orderBy)
      .limit(q.pageSize).offset(q.pageIndex * q.pageSize);

    const [cnt] = await tx.select({ c: sql<number>`count(*)::int` })
      .from(a)
      .leftJoin(msc, eq(a.mscId, msc.id))
      .leftJoin(feed, eq(a.feedProductId, feed.id))
      .where(where);

    const list: AnalysisListRow[] = rows.map((r) => {
      const res = r.result as AnalysisResult;
      return {
        id: r.id, mscId: r.mscId, feedProductId: r.feedProductId,
        productName: r.productName, category: r.category, model: r.model,
        createdAt: r.createdAt.toISOString(),
        sector: res?.sector ? String(res.sector).slice(0, 120) : null,
        summary: res?.summary ?? null,
        keywordCount: Array.isArray(res?.keywords) ? res.keywords.length : 0,
        result: res,
      };
    });
    return { rows: list, total: cnt?.c ?? 0 };
  });
}
