// Çok ürünlü affiliate içerikleri (0193): karşılaştırma / "en iyi X" listesi / satın alma rehberi + WordPress yazısı yayınları.
// data şeması ve güvenli mod temizliği apps/web/src/lib/affiliate/articles.ts'te (SAF); burada yalnız saklama.
import { and, desc, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type AffiliateArticleKind = "compare" | "roundup" | "guide";
export type AffiliateArticleRow = typeof schema.affiliateArticles.$inferSelect;
export type AffiliateArticlePublicationRow = typeof schema.affiliateArticlePublications.$inferSelect;
export type AffiliateArticlePublicationStatus = "published" | "draft" | "error" | "removed";

export async function getAffiliateArticle(tenantId: string, id: string): Promise<AffiliateArticleRow | null> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.affiliateArticles;
    return (await tx.select().from(a).where(eq(a.id, id)).limit(1))[0] ?? null;
  });
}

export interface AffiliateArticleInput {
  id?: string; kind: AffiliateArticleKind; lang: string; title: string; productIds: string[];
  options: Record<string, unknown>; data: Record<string, unknown>; model?: string | null; edited: boolean;
}
/** Yeni kayıt ya da mevcut kaydı günceller (id). */
export async function saveAffiliateArticle(tenantId: string, input: AffiliateArticleInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.affiliateArticles;
    const values = {
      kind: input.kind, lang: input.lang, title: input.title, productIds: input.productIds, options: input.options, data: input.data,
      edited: input.edited, updatedAt: new Date(), ...(input.model !== undefined ? { model: input.model } : {}),
    };
    if (input.id) {
      const r = await tx.update(a).set(values).where(eq(a.id, input.id)).returning({ id: a.id });
      if (!r[0]) throw new Error("İçerik bulunamadı.");
      return { id: r[0].id };
    }
    const [r] = await tx.insert(a).values({ tenantId, ...values }).returning({ id: a.id });
    return { id: r.id };
  });
}

export async function deleteAffiliateArticle(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.affiliateArticles).where(eq(schema.affiliateArticles.id, id)));
}

export interface AffiliateArticlePublicationView extends AffiliateArticlePublicationRow { channelName: string; storeUrl: string }
export async function listAffiliateArticlePublications(tenantId: string, articleId: string): Promise<AffiliateArticlePublicationView[]> {
  return withTenant(tenantId, async (tx) => {
    const x = schema.affiliateArticlePublications;
    const rows = await tx.select({ row: x, channelName: schema.channels.name, storeUrl: schema.channels.storeUrl }).from(x)
      .innerJoin(schema.channels, eq(schema.channels.id, x.channelId))
      .where(eq(x.articleId, articleId)).orderBy(desc(x.updatedAt));
    return rows.map((r) => ({ ...r.row, channelName: r.channelName, storeUrl: r.storeUrl }));
  });
}

export async function getAffiliateArticlePublication(tenantId: string, articleId: string, channelId: string): Promise<AffiliateArticlePublicationRow | null> {
  return withTenant(tenantId, async (tx) => {
    const x = schema.affiliateArticlePublications;
    return (await tx.select().from(x).where(and(eq(x.articleId, articleId), eq(x.channelId, channelId))).limit(1))[0] ?? null;
  });
}

/** Yayın sonucunu yazar (yoksa açar). Hata yazımında wp_post_id/link korunur (undefined geçilirse). */
export async function saveAffiliateArticlePublication(tenantId: string, input: {
  articleId: string; channelId: string; status: AffiliateArticlePublicationStatus; wpPostId?: number | null; link?: string | null; error?: string | null;
}): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const x = schema.affiliateArticlePublications;
    const now = new Date();
    const set: Partial<typeof x.$inferInsert> = { status: input.status, lastError: input.error ?? null, updatedAt: now };
    if (input.wpPostId !== undefined) set.wpPostId = input.wpPostId;
    if (input.link !== undefined) set.link = input.link;
    if (input.status === "published" || input.status === "draft") set.publishedAt = now;
    await tx.insert(x).values({ tenantId, articleId: input.articleId, channelId: input.channelId, ...set })
      .onConflictDoUpdate({ target: [x.articleId, x.channelId], set });
  });
}

/** Ürünlerin siteler başına Woo ürün id'leri (yazıdaki [pa_product]/[pa_compare] kısa kodları için; yalnız yayındakiler). */
export async function affiliateWooIdsFor(tenantId: string, channelId: string, productIds: string[]): Promise<Record<string, number>> {
  if (!productIds.length) return {};
  return withTenant(tenantId, async (tx) => {
    const a = schema.affiliatePublications;
    const rows = await tx.select({ productId: a.productId, wooId: a.wooProductId }).from(a)
      .where(and(eq(a.channelId, channelId), eq(a.status, "published"), sql`${a.productId} in (${sql.join(productIds.map((id) => sql`${id}`), sql`, `)})`));
    return Object.fromEntries(rows.filter((r) => r.wooId).map((r) => [r.productId, Number(r.wooId)]));
  });
}
