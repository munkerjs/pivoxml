// Affiliate BLOG YAZILARI (0193): tekli inceleme / karşılaştırma / X vs Y / "en iyi X" / alternatifleri / satın alma rehberi /
// nasıl yapılır / SSS yazısı + WordPress yazısı yayınları. data şeması ve güvenli mod temizliği apps/web/src/lib/affiliate/articles.ts'te
// (SAF), ayrıntılı ayarlar (options) articleSettings.ts'te; burada yalnız saklama. `kind` text (CHECK yok) → yeni tür migration istemez.
// options.video = { jobId, productId, youtube? } — yazıya bağlı AI ürün videosu (product_video_jobs); bitince yazı sitede yeniden gönderilir.
import { and, desc, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

const rowsOf = <T = Record<string, unknown>>(r: unknown): T[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as T[];
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AffiliateArticleKind = "review" | "compare" | "versus" | "roundup" | "alternatives" | "guide" | "howto" | "faq" | "project";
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

/** options'a alan(lar) ekler / değiştirir (jsonb birleştirme; diğer ayarlar korunur). */
export async function patchAffiliateArticleOptions(tenantId: string, id: string, patch: Record<string, unknown>): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.affiliateArticles;
    const r = await tx.update(a).set({ options: sql`${a.options} || ${JSON.stringify(patch)}::jsonb` }).where(eq(a.id, id)).returning({ id: a.id });
    return r.length > 0;
  });
}

/** Bir AI video işine bağlı yazılar (video bitince sitedeki yazıyı yeniden göndermek için). */
export async function findAffiliateArticlesByVideoJob(tenantId: string, jobId: string): Promise<string[]> {
  if (!uuidRe.test(jobId)) return [];
  return withTenant(tenantId, async (tx) => rowsOf<{ id: string }>(await tx.execute(sql`
    select id from affiliate_articles where options->'video'->>'jobId' = ${jobId}`)).map((r) => String(r.id)));
}

export interface AffiliateArticleBrief {
  id: string; kind: string; lang: string; title: string; edited: boolean; updatedAt: string; wordCount: number | null;
  productCount: number; videoJobId: string | null; videoStatus: string | null; hasYoutube: boolean;
  sites: { channelId: string; name: string; status: string; link: string | null }[];
}
/** Ürünün yer aldığı yazılar (ürün detayı özeti; en yeni önce). */
export async function listAffiliateArticlesForProduct(tenantId: string, productId: string, limit = 50): Promise<AffiliateArticleBrief[]> {
  if (!uuidRe.test(productId)) return [];
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf<Record<string, unknown>>(await tx.execute(sql`
      select ar.id, ar.kind, ar.lang, ar.title, ar.edited, to_json(ar.updated_at)#>>'{}' as updated_iso,
        case when ar.data->>'wordCount' ~ '^[0-9]+$' then (ar.data->>'wordCount')::int end as word_count, cardinality(ar.product_ids) as n,
        ar.options->'video'->>'jobId' as job_id, coalesce(jsonb_typeof(ar.data->'youtube') = 'object', false) as has_yt,
        (select v.status from product_video_jobs v where v.id::text = ar.options->'video'->>'jobId') as video_status
      from affiliate_articles ar where ${productId}::uuid = any(ar.product_ids) order by ar.updated_at desc limit ${limit}`));
    if (!rows.length) return [];
    const ids = rows.map((r) => String(r.id));
    const pubs = rowsOf<{ articleId: string; channelId: string; name: string; status: string; link: string | null }>(await tx.execute(sql`
      select x.article_id as "articleId", x.channel_id as "channelId", ch.name, x.status, x.link from affiliate_article_publications x
      join channels ch on ch.id = x.channel_id
      where x.article_id = any(array[${sql.join(ids.map((i) => sql`${i}`), sql`, `)}]::uuid[]) and x.status <> 'removed'`));
    return rows.map((r) => ({
      id: String(r.id), kind: String(r.kind), lang: String(r.lang), title: String(r.title ?? ""), edited: !!r.edited, updatedAt: String(r.updated_iso),
      wordCount: r.word_count == null ? null : Number(r.word_count), productCount: Number(r.n) || 0,
      videoJobId: (r.job_id as string | null) ?? null, videoStatus: (r.video_status as string | null) ?? null, hasYoutube: !!r.has_yt,
      sites: pubs.filter((p) => String(p.articleId) === String(r.id)).map((p) => ({ channelId: p.channelId, name: p.name, status: p.status, link: p.link })),
    }));
  });
}

/**
 * "İlgili yazılar" iç bağlantıları: aynı sitede yayındaki diğer yazılar — ortak ürünü olanlar önce, sonra en yeniler.
 * Yalnız sitenin döndürdüğü bağlantı (link) olan yayınlar.
 */
export async function listRelatedArticleLinks(tenantId: string, channelId: string, articleId: string, productIds: string[], limit = 5): Promise<{ title: string; url: string }[]> {
  if (!uuidRe.test(channelId) || !uuidRe.test(articleId)) return [];
  const pids = productIds.filter((p) => uuidRe.test(p));
  const shared = pids.length
    ? sql`cardinality(array(select unnest(ar.product_ids) intersect select unnest(array[${sql.join(pids.map((i) => sql`${i}`), sql`, `)}]::uuid[])))`
    : sql`0`;
  return withTenant(tenantId, async (tx) => rowsOf<{ title: string; url: string }>(await tx.execute(sql`
    select ar.title, x.link as url from affiliate_article_publications x join affiliate_articles ar on ar.id = x.article_id
    where x.channel_id = ${channelId}::uuid and x.article_id <> ${articleId}::uuid and x.status = 'published' and x.link is not null and ar.title <> ''
    order by ${shared} desc, x.published_at desc nulls last limit ${limit}`)).map((r) => ({ title: String(r.title), url: String(r.url) })));
}
