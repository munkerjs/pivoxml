import { and, eq, isNotNull } from "drizzle-orm";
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
