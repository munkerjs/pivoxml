import { eq, asc, desc, sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

export type CompetitorLinkRow = typeof schema.competitorLinks.$inferSelect;

/** Takip edilen ürün sayısı — paket limiti için. DISTINCT MSC (bizim ürün) + her MSC'siz link ayrı sayılır. */
export async function countTrackedProducts(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({
      n: sql<number>`(count(distinct ${schema.competitorLinks.mscId}) filter (where ${schema.competitorLinks.mscId} is not null) + count(*) filter (where ${schema.competitorLinks.mscId} is null))::int`,
    }).from(schema.competitorLinks);
    return r?.n ?? 0;
  });
}

/** Bu msc zaten takipte mi? (limit kontrolünde yeni ürün mü olduğunu anlamak için) */
export async function isMscTracked(tenantId: string, mscId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ id: schema.competitorLinks.id }).from(schema.competitorLinks).where(eq(schema.competitorLinks.mscId, mscId)).limit(1);
    return !!r;
  });
}

export async function listLinksForMsc(tenantId: string, mscId: string): Promise<CompetitorLinkRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.competitorLinks).where(eq(schema.competitorLinks.mscId, mscId)).orderBy(asc(schema.competitorLinks.createdAt)));
}
export async function addCompetitorLink(tenantId: string, input: { mscId: string | null; targetId: string; url: string; title?: string | null }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.competitorLinks).values({ tenantId, mscId: input.mscId ?? null, targetId: input.targetId, url: input.url, title: input.title ?? null }).onConflictDoNothing().returning({ id: schema.competitorLinks.id });
    return { id: r?.id ?? "" };
  });
}
export async function deleteCompetitorLink(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.competitorLinks).where(eq(schema.competitorLinks.id, id)));
}
export async function updateCompetitorLink(tenantId: string, id: string, patch: { url?: string; title?: string | null }): Promise<void> {
  const set: Record<string, unknown> = {};
  if (patch.url !== undefined) set.url = patch.url;
  if (patch.title !== undefined) set.title = patch.title;
  if (Object.keys(set).length === 0) return;
  await withTenant(tenantId, (tx) => tx.update(schema.competitorLinks).set(set).where(eq(schema.competitorLinks.id, id)));
}
export async function listObservations(tenantId: string, linkId: string, limit = 60): Promise<(typeof schema.competitorObservations.$inferSelect)[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.competitorObservations).where(eq(schema.competitorObservations.linkId, linkId)).orderBy(desc(schema.competitorObservations.scrapedAt)).limit(limit));
}
export async function listLinksForTargetAdmin(targetId: string): Promise<{ id: string; tenantId: string; mscId: string | null; url: string; lastPrice: string | null; lastSalePrice: string | null }[]> {
  return getDb().select({
    id: schema.competitorLinks.id, tenantId: schema.competitorLinks.tenantId, mscId: schema.competitorLinks.mscId, url: schema.competitorLinks.url,
    lastPrice: schema.competitorLinks.lastPrice, lastSalePrice: schema.competitorLinks.lastSalePrice,
  }).from(schema.competitorLinks).where(eq(schema.competitorLinks.targetId, targetId));
}
export interface CompetitorCompareLink {
  linkId: string; mscId: string | null; url: string; productName: string; sku: string | null; vatRate: string | null;
  targetName: string; pricesVatIncluded: boolean; lastPrice: string | null; lastSalePrice: string | null; lastScrapedAt: Date | null; lastError: string | null;
}
/** Tenant genelinde tüm rakip linkleri + ürün/hedef bilgisi (Takip Edilen Ürünler grid'i için).
 *  MSC'siz (bize ait olmayan) linkler de gelir; adı `title`'dan alınır. */
export async function listCompetitorLinksForTenant(tenantId: string): Promise<CompetitorCompareLink[]> {
  return withTenant(tenantId, (tx) => tx.select({
    linkId: schema.competitorLinks.id, mscId: schema.competitorLinks.mscId, url: schema.competitorLinks.url,
    lastPrice: schema.competitorLinks.lastPrice, lastSalePrice: schema.competitorLinks.lastSalePrice,
    lastScrapedAt: schema.competitorLinks.lastScrapedAt, lastError: schema.competitorLinks.lastError,
    productName: sql<string>`coalesce(${schema.masterStockCards.name}, ${schema.competitorLinks.title}, 'İsimsiz')`,
    sku: schema.masterStockCards.sku, vatRate: schema.masterStockCards.vatRate,
    targetName: schema.scrapeTargets.name, pricesVatIncluded: schema.scrapeTargets.pricesVatIncluded,
  }).from(schema.competitorLinks)
    .leftJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.competitorLinks.mscId))
    .innerJoin(schema.scrapeTargets, eq(schema.scrapeTargets.id, schema.competitorLinks.targetId))
    .orderBy(asc(sql`coalesce(${schema.masterStockCards.name}, ${schema.competitorLinks.title})`)));
}

export async function recordObservation(tenantId: string, linkId: string, o: { price: number | null; salePrice: number | null; stock: string | null; brand: string | null; category: string | null; sku: string | null; error?: string | null }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    if (o.error) {
      await tx.update(schema.competitorLinks).set({ lastError: o.error, lastScrapedAt: new Date() }).where(eq(schema.competitorLinks.id, linkId));
      return;
    }
    await tx.insert(schema.competitorObservations).values({
      tenantId, linkId, price: o.price != null ? String(o.price) : null, salePrice: o.salePrice != null ? String(o.salePrice) : null,
      stock: o.stock, brand: o.brand, category: o.category, sku: o.sku,
    });
    await tx.update(schema.competitorLinks).set({
      lastPrice: o.price != null ? String(o.price) : null, lastSalePrice: o.salePrice != null ? String(o.salePrice) : null,
      lastStock: o.stock, lastScrapedAt: new Date(), lastError: null,
    }).where(eq(schema.competitorLinks.id, linkId));
  });
}
