import { and, eq, sql, desc } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface MergeSuggestionRow {
  id: string; mscId: string; candidateFeedProductId: string; method: "barcode" | "trigram"; score: string; status: string;
  mscName: string; mscBarcode: string | null;
  candName: string | null; candGtin: string | null; candSupplier: string | null; candFeed: string | null;
  candPrice: string | null; candStock: number;
}

/** Bir MSC için bekleyen aday kaynaklar — fiyat/stok/iskonto alanlarıyla (karşılaştırma tablosu için).
 *  Şekil `MscSourceRow` ile uyumlu (id=suggestionId, isPrimary=false, priority=0) + suggestionId/method/score. */
export interface SourceCandidateRow {
  id: string; suggestionId: string; method: "barcode" | "trigram"; score: string;
  feedProductId: string; feedId: string | null; supplierId: string | null;
  isPrimary: boolean; priority: number;
  supplierName: string | null; feedName: string | null;
  productName: string | null; gtin: string | null;
  listPrice: string | null; currency: string | null; priceConverted: string | null; stock: number;
  discount1: string | null; discount2: string | null; discount3: string | null; discount4: string | null; discount5: string | null;
  discountsEnabled: boolean;
}

export async function listSourceCandidatesForMsc(tenantId: string, mscId: string): Promise<SourceCandidateRow[]> {
  return withTenant(tenantId, async (tx) => {
    const ms = schema.mergeSuggestions, fp = schema.feedProducts, sup = schema.suppliers, sf = schema.supplierFeeds;
    const rows = await tx
      .select({
        id: ms.id, suggestionId: ms.id, method: ms.method, score: ms.score,
        feedProductId: fp.id, feedId: fp.feedId, supplierId: fp.supplierId,
        supplierName: sup.name, feedName: sf.name, productName: fp.name, gtin: fp.gtin,
        listPrice: fp.price, currency: fp.currency, priceConverted: fp.priceConverted, stock: fp.stock,
        discount1: fp.discount1, discount2: fp.discount2, discount3: fp.discount3, discount4: fp.discount4, discount5: fp.discount5,
        discountsEnabled: sf.discountsEnabled,
      })
      .from(ms)
      .innerJoin(fp, eq(fp.id, ms.candidateFeedProductId))
      .leftJoin(sf, eq(sf.id, fp.feedId))
      .leftJoin(sup, eq(sup.id, fp.supplierId))
      .where(and(eq(ms.tenantId, tenantId), eq(ms.mscId, mscId), eq(ms.status, "pending")));
    return rows.map((r) => ({ ...r, isPrimary: false, priority: 0 })) as SourceCandidateRow[];
  });
}

/** Bekleyen birleştirme önerileri (her iki taraftan bilgiyle). */
export async function listPendingMergeSuggestions(tenantId: string): Promise<MergeSuggestionRow[]> {
  return withTenant(tenantId, async (tx) => {
    const ms = schema.mergeSuggestions, m = schema.masterStockCards, fp = schema.feedProducts, sup = schema.suppliers, sf = schema.supplierFeeds;
    const rows = await tx
      .select({
        id: ms.id, mscId: ms.mscId, candidateFeedProductId: ms.candidateFeedProductId, method: ms.method, score: ms.score, status: ms.status,
        mscName: m.name, mscBarcode: m.barcode,
        candName: fp.name, candGtin: fp.gtin, candSupplier: sup.name, candFeed: sf.name, candPrice: fp.price, candStock: fp.stock,
      })
      .from(ms)
      .innerJoin(m, eq(m.id, ms.mscId))
      .innerJoin(fp, eq(fp.id, ms.candidateFeedProductId))
      .leftJoin(sf, eq(sf.id, fp.feedId))
      .leftJoin(sup, eq(sup.id, fp.supplierId))
      .where(and(eq(ms.tenantId, tenantId), eq(ms.status, "pending")))
      .orderBy(desc(ms.score), desc(ms.createdAt));
    return rows as MergeSuggestionRow[];
  });
}

/** Bekleyen öneri sayısı (nav rozeti için). */
export async function pendingMergeCount(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [{ v }] = await tx.select({ v: sql<number>`count(*)::int` }).from(schema.mergeSuggestions)
      .where(and(eq(schema.mergeSuggestions.tenantId, tenantId), eq(schema.mergeSuggestions.status, "pending")));
    return v;
  });
}

/** Öneriyi reddeder. */
export async function rejectMergeSuggestion(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.mergeSuggestions).set({ status: "rejected", updatedAt: new Date() })
      .where(and(eq(schema.mergeSuggestions.id, id), eq(schema.mergeSuggestions.tenantId, tenantId)));
  });
}

/** Öneriyi kabul eder: aday feed ürününü hedef MSC'ye kaynak ekler, adayın MSC'sini (varsa) kapatır. */
export async function acceptMergeSuggestion(tenantId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  return withTenant(tenantId, async (tx) => {
    const [sug] = await tx.select().from(schema.mergeSuggestions)
      .where(and(eq(schema.mergeSuggestions.id, id), eq(schema.mergeSuggestions.tenantId, tenantId))).limit(1);
    if (!sug || sug.status !== "pending") return { ok: false, error: "Öneri bulunamadı veya işlenmiş." };
    const [fp] = await tx.select({ feedId: schema.feedProducts.feedId, supplierId: schema.feedProducts.supplierId })
      .from(schema.feedProducts).where(eq(schema.feedProducts.id, sug.candidateFeedProductId)).limit(1);
    const [ownMsc] = await tx.select({ id: schema.masterStockCards.id })
      .from(schema.masterStockCards).where(eq(schema.masterStockCards.sourceFeedProductId, sug.candidateFeedProductId)).limit(1);
    await tx.insert(schema.mscSources).values({
      tenantId, mscId: sug.mscId, feedProductId: sug.candidateFeedProductId,
      feedId: fp?.feedId ?? null, supplierId: fp?.supplierId ?? null, isPrimary: false,
      priority: 100,
    }).onConflictDoNothing();
    if (ownMsc && ownMsc.id !== sug.mscId) {
      await tx.update(schema.masterStockCards).set({ published: false, updatedAt: new Date() }).where(eq(schema.masterStockCards.id, ownMsc.id));
    }
    await tx.update(schema.mergeSuggestions).set({ status: "merged", updatedAt: new Date() }).where(eq(schema.mergeSuggestions.id, id));
    return { ok: true };
  });
}
