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
export async function addCompetitorLink(tenantId: string, input: { mscId: string | null; targetId: string; url: string; title?: string | null; compName?: string | null; compPack?: number | null; channelIds?: string[] }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.competitorLinks).values({ tenantId, mscId: input.mscId ?? null, targetId: input.targetId, url: input.url, title: input.title ?? null, compName: input.compName ?? null, compPack: input.compPack ?? null, channelIds: [...new Set(input.channelIds ?? [])] }).onConflictDoNothing().returning({ id: schema.competitorLinks.id });
    return { id: r?.id ?? "" };
  });
}
export async function deleteCompetitorLink(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.competitorLinks).where(eq(schema.competitorLinks.id, id)));
}
export async function updateCompetitorLink(tenantId: string, id: string, patch: { url?: string; title?: string | null; channelIds?: string[] }): Promise<void> {
  const set: Record<string, unknown> = {};
  if (patch.channelIds !== undefined) set.channelIds = [...new Set(patch.channelIds)];
  if (patch.url !== undefined) set.url = patch.url;
  if (patch.title !== undefined) set.title = patch.title;
  if (Object.keys(set).length === 0) return;
  await withTenant(tenantId, (tx) => tx.update(schema.competitorLinks).set(set).where(eq(schema.competitorLinks.id, id)));
}
export async function listObservations(tenantId: string, linkId: string, limit = 60): Promise<(typeof schema.competitorObservations.$inferSelect)[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.competitorObservations).where(eq(schema.competitorObservations.linkId, linkId)).orderBy(desc(schema.competitorObservations.scrapedAt)).limit(limit));
}
export async function listLinksForTargetAdmin(targetId: string): Promise<{ id: string; tenantId: string; mscId: string | null; url: string; lastPrice: string | null; lastSalePrice: string | null; compName: string | null; compPack: number | null }[]> {
  return getDb().select({
    id: schema.competitorLinks.id, tenantId: schema.competitorLinks.tenantId, mscId: schema.competitorLinks.mscId, url: schema.competitorLinks.url,
    lastPrice: schema.competitorLinks.lastPrice, lastSalePrice: schema.competitorLinks.lastSalePrice,
    compName: schema.competitorLinks.compName, compPack: schema.competitorLinks.compPack,
  }).from(schema.competitorLinks).where(eq(schema.competitorLinks.targetId, targetId));
}
export interface CompetitorCompareLink {
  linkId: string; mscId: string | null; url: string; productName: string; sku: string | null; vatRate: string | null;
  targetName: string; pricesVatIncluded: boolean; lastPrice: string | null; lastSalePrice: string | null; lastScrapedAt: Date | null; lastError: string | null;
  targetId: string; image: string | null; brand: string | null; category: string | null; lastStock: string | null;
  repricePrice: string | null; repriceRuleId: string | null; repriceUpdatedAt: Date | null; createdAt: Date;
  /** Rakip ürün adı + paket adedi (birim fiyat kıyası); kartın adet artış miktarı (min. satış). */
  compName: string | null; compPack: number | null; orderIncrement: number | null;
  /** 0200 platform (Akakçe) alanları. */
  targetKind: string; offers: (typeof schema.competitorLinks.$inferSelect)["offers"]; ourRank: number | null; sellerCount: number | null; leaderName: string | null;
  /** 0203: kıyaslandığı mağaza siteleri (boş = tüm siteler); kartın site bazlı otomatik fiyatı. */
  channelIds: string[]; repriceByChannel: (typeof schema.masterStockCards.$inferSelect)["repriceByChannel"]; repriceMode: string | null;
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
    targetId: schema.competitorLinks.targetId, image: sql<string | null>`${schema.masterStockCards.images}->>0`,
    brand: schema.masterStockCards.brand, category: schema.masterStockCards.category, lastStock: schema.competitorLinks.lastStock,
    repricePrice: schema.masterStockCards.repricePrice, repriceRuleId: schema.masterStockCards.repriceRuleId,
    repriceUpdatedAt: schema.masterStockCards.repriceUpdatedAt, createdAt: schema.competitorLinks.createdAt,
    compName: schema.competitorLinks.compName, compPack: schema.competitorLinks.compPack, orderIncrement: schema.masterStockCards.orderIncrement,
    targetKind: schema.scrapeTargets.kind, offers: schema.competitorLinks.offers, ourRank: schema.competitorLinks.ourRank,
    sellerCount: schema.competitorLinks.sellerCount, leaderName: schema.competitorLinks.leaderName,
    channelIds: schema.competitorLinks.channelIds, repriceByChannel: schema.masterStockCards.repriceByChannel, repriceMode: schema.masterStockCards.repriceMode,
  }).from(schema.competitorLinks)
    .leftJoin(schema.masterStockCards, eq(schema.masterStockCards.id, schema.competitorLinks.mscId))
    .innerJoin(schema.scrapeTargets, eq(schema.scrapeTargets.id, schema.competitorLinks.targetId))
    .orderBy(asc(sql`coalesce(${schema.masterStockCards.name}, ${schema.competitorLinks.title})`)));
}

/** Her link için son `perLink` gözlem (eskiden yeniye) — tablo mini grafiği ve ürün fiyat geçmişi için. */
export async function listRecentObservations(tenantId: string, opts: { perLink?: number; linkIds?: string[] } = {}): Promise<{ linkId: string; price: number; at: Date }[]> {
  const per = Math.min(120, Math.max(2, opts.perLink ?? 14));
  if (opts.linkIds && !opts.linkIds.length) return [];
  return withTenant(tenantId, async (tx) => {
    const only = opts.linkIds ? sql`and o.link_id in (${sql.join(opts.linkIds.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``;
    const res = await tx.execute(sql`select link_id::text lid, eff::float8 eff, scraped_at at_ from (
        select o.link_id, coalesce(nullif(o.sale_price, 0), o.price) eff, o.scraped_at,
          row_number() over (partition by o.link_id order by o.scraped_at desc) rn
        from competitor_observations o where coalesce(nullif(o.sale_price, 0), o.price) > 0 ${only}) x
      where rn <= ${per} order by link_id, scraped_at`);
    const rows = ((res as { rows?: Record<string, unknown>[] }).rows ?? (res as unknown as Record<string, unknown>[]));
    return rows.map((r) => ({ linkId: String(r.lid), price: Number(r.eff), at: new Date(r.at_ as string) }));
  });
}

export async function recordObservation(tenantId: string, linkId: string, o: { price: number | null; salePrice: number | null; stock: string | null; brand: string | null; category: string | null; sku: string | null; error?: string | null; name?: string | null; pack?: number | null }): Promise<void> {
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
      // Sayfadan ürün adı okunduysa paket adedi onunla güncellenir (birim fiyat kıyası).
      ...(o.name ? { compName: o.name.slice(0, 300), compPack: o.pack ?? null } : {}),
    }).where(eq(schema.competitorLinks.id, linkId));
  });
}
