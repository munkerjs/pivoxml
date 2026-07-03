import { and, eq, sql, desc, inArray } from "drizzle-orm";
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

/** Sayfalı/filtreli birleştirme önerileri — grid için (her iki üründen görsel + fiyat/stok alanları). */
export interface MergeGridRow {
  id: string; method: "barcode" | "trigram"; score: string;
  mscId: string; mscName: string; mscBarcode: string | null; mscBrand: string | null; mscSku: string | null; mscImages: string[] | null;
  mscListPrice: string | null; mscFxRate: string | null; mscCostCurrency: string | null;
  mscD1: string | null; mscD2: string | null; mscD3: string | null; mscD4: string | null; mscD5: string | null;
  candFeedProductId: string; candName: string | null; candGtin: string | null; candBrand: string | null; candImages: string[] | null;
  candSupplier: string | null; candFeed: string | null;
  candPrice: string | null; candCurrency: string | null; candPriceConverted: string | null; candStock: number; candDiscountsEnabled: boolean;
  candD1: string | null; candD2: string | null; candD3: string | null; candD4: string | null; candD5: string | null;
}
export interface MergeGridResult { rows: MergeGridRow[]; total: number; barcodeCount: number }

export async function listMergeSuggestionsPage(
  tenantId: string,
  opts: { pageIndex: number; pageSize: number; method?: "barcode" | "trigram"; search?: string },
): Promise<MergeGridResult> {
  return withTenant(tenantId, async (tx) => {
    const ms = schema.mergeSuggestions, m = schema.masterStockCards, fp = schema.feedProducts, sup = schema.suppliers, sf = schema.supplierFeeds;
    const conds = [eq(ms.tenantId, tenantId), eq(ms.status, "pending")];
    if (opts.method) conds.push(eq(ms.method, opts.method));
    if (opts.search && opts.search.trim()) {
      const q = `%${opts.search.trim().toLowerCase()}%`;
      conds.push(sql`(lower(${m.name}) like ${q} or lower(${fp.name}) like ${q} or lower(coalesce(${m.brand},'')) like ${q} or ${m.barcode} like ${q} or ${fp.gtin} like ${q})`);
    }
    const where = and(...conds);

    const rows = await tx
      .select({
        id: ms.id, method: ms.method, score: ms.score,
        mscId: m.id, mscName: m.name, mscBarcode: m.barcode, mscBrand: m.brand, mscSku: m.sku, mscImages: m.images,
        mscListPrice: m.listPrice, mscFxRate: m.fxRate, mscCostCurrency: m.costCurrency,
        mscD1: m.discount1, mscD2: m.discount2, mscD3: m.discount3, mscD4: m.discount4, mscD5: m.discount5,
        candFeedProductId: fp.id, candName: fp.name, candGtin: fp.gtin, candBrand: fp.brand, candImages: fp.images,
        candSupplier: sup.name, candFeed: sf.name,
        candPrice: fp.price, candCurrency: fp.currency, candPriceConverted: fp.priceConverted, candStock: fp.stock, candDiscountsEnabled: sf.discountsEnabled,
        candD1: fp.discount1, candD2: fp.discount2, candD3: fp.discount3, candD4: fp.discount4, candD5: fp.discount5,
      })
      .from(ms)
      .innerJoin(m, eq(m.id, ms.mscId))
      .innerJoin(fp, eq(fp.id, ms.candidateFeedProductId))
      .leftJoin(sf, eq(sf.id, fp.feedId))
      .leftJoin(sup, eq(sup.id, fp.supplierId))
      .where(where)
      .orderBy(desc(ms.method), desc(ms.score), desc(ms.createdAt))
      .limit(opts.pageSize).offset(opts.pageIndex * opts.pageSize);

    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(ms)
      .innerJoin(m, eq(m.id, ms.mscId)).innerJoin(fp, eq(fp.id, ms.candidateFeedProductId)).where(where);
    const [{ barcodeCount }] = await tx.select({ barcodeCount: sql<number>`count(*)::int` }).from(ms)
      .where(and(eq(ms.tenantId, tenantId), eq(ms.status, "pending"), eq(ms.method, "barcode")));

    return { rows: rows as MergeGridRow[], total, barcodeCount };
  });
}

/** Birden çok öneriyi reddeder. */
export async function rejectMergeSuggestions(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.mergeSuggestions).set({ status: "rejected", updatedAt: new Date() })
      .where(and(eq(schema.mergeSuggestions.tenantId, tenantId), inArray(schema.mergeSuggestions.id, ids)));
  });
}

/** Birden çok öneriyi kabul eder (tek tek acceptMergeSuggestion). Kaç tanesi başarılı döner. */
export async function acceptMergeSuggestions(tenantId: string, ids: string[]): Promise<number> {
  let ok = 0;
  for (const id of ids) { const r = await acceptMergeSuggestion(tenantId, id); if (r.ok) ok++; }
  return ok;
}

/** Tüm bekleyen BARKOD eşleşmelerini (yüksek güven) toplu birleştirir. Kaç tanesi eklendi döner. */
export async function acceptAllBarcodeSuggestions(tenantId: string): Promise<number> {
  const ids = await withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: schema.mergeSuggestions.id }).from(schema.mergeSuggestions)
      .where(and(eq(schema.mergeSuggestions.tenantId, tenantId), eq(schema.mergeSuggestions.status, "pending"), eq(schema.mergeSuggestions.method, "barcode")));
    return rows.map((r) => r.id);
  });
  return acceptMergeSuggestions(tenantId, ids);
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
