// Affiliate Marketing (0181): platformlar, kategori/marka ağacı, link ile eklenen ürünler ve yorumları.
// Sayım alt sorguları tablo adıyla nitelenir (drizzle tek tablolu select'te sütunu niteliksiz yazar → yanlış eşleşir).
// Ürünler MSC'den bağımsızdır; scraper sonucu `saveAffiliateScrape` ile yazılır (yorumlar external_id ile upsert,
// kullanıcının "içerikte kullan" seçimi korunur).
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";
import type { AffiliateSpec, AffiliateVideo, AffiliateReviewInsights } from "./schema/affiliate";

export type AffiliatePlatformRow = typeof schema.affiliatePlatforms.$inferSelect;
export type AffiliateReviewRow = typeof schema.affiliateReviews.$inferSelect;
export type AffiliateProductStatus = "draft" | "ready" | "archived";
export type AffiliateScrapeStatus = "pending" | "ok" | "partial" | "blocked" | "error";

/** Türkçe karakterleri sadeleştirip URL dostu slug üretir. */
export function affiliateSlug(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u" };
  return s.replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => map[c] ?? c).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}

// ── Platformlar ─────────────────────────────────────────────────────────────

export async function listAffiliatePlatforms(tenantId: string): Promise<(AffiliatePlatformRow & { productCount: number })[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliatePlatforms;
    const rows = await tx.select({
      row: p,
      productCount: sql<number>`(select count(*)::int from affiliate_products ap where ap.platform_id = affiliate_platforms.id)`,
    }).from(p).orderBy(asc(p.name));
    return rows.map((r) => ({ ...r.row, productCount: r.productCount }));
  });
}

export interface AffiliatePlatformInput { id?: string; kind?: string; name: string; domain: string; trackingTag: string; isActive: boolean }
export async function saveAffiliatePlatform(tenantId: string, input: AffiliatePlatformInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliatePlatforms;
    const values = { name: input.name, domain: input.domain.toLowerCase().replace(/^www\./, ""), trackingTag: input.trackingTag, isActive: input.isActive, updatedAt: new Date() };
    if (input.id) {
      await tx.update(p).set(values).where(eq(p.id, input.id));
      return { id: input.id };
    }
    const [r] = await tx.insert(p).values({ tenantId, kind: input.kind ?? "amazon", ...values }).returning({ id: p.id });
    return { id: r.id };
  });
}

export async function deleteAffiliatePlatform(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.affiliatePlatforms).where(eq(schema.affiliatePlatforms.id, id)));
}

/** Alan adına göre platformu bulur; yoksa takip etiketi BOŞ olarak açar (kullanıcı Platformlar'dan doldurur). */
export async function findOrCreateAffiliatePlatform(tenantId: string, kind: string, domain: string, name: string): Promise<AffiliatePlatformRow> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliatePlatforms;
    const d = domain.toLowerCase().replace(/^www\./, "");
    const found = await tx.select().from(p).where(and(eq(p.kind, kind), sql`lower(${p.domain}) = ${d}`)).limit(1);
    if (found[0]) return found[0];
    const [r] = await tx.insert(p).values({ tenantId, kind, name, domain: d }).onConflictDoNothing().returning();
    if (r) return r;
    const again = await tx.select().from(p).where(and(eq(p.kind, kind), sql`lower(${p.domain}) = ${d}`)).limit(1);
    return again[0];
  });
}

// ── Kategoriler ─────────────────────────────────────────────────────────────

export interface AffiliateCategoryRow { id: string; parentId: string | null; name: string; slug: string; description: string; source: string; productCount: number; updatedAt: Date }
export async function listAffiliateCategories(tenantId: string): Promise<AffiliateCategoryRow[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateCategories;
    return tx.select({
      id: c.id, parentId: c.parentId, name: c.name, slug: c.slug, description: c.description, source: c.source, updatedAt: c.updatedAt,
      productCount: sql<number>`(select count(*)::int from affiliate_products ap where ap.category_id = affiliate_categories.id)`,
    }).from(c).orderBy(asc(c.name));
  });
}

export interface AffiliateCategoryInput { id?: string; parentId: string | null; name: string; slug?: string; description: string }
export async function saveAffiliateCategory(tenantId: string, input: AffiliateCategoryInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateCategories;
    const values = { parentId: input.parentId, name: input.name, slug: input.slug?.trim() || affiliateSlug(input.name), description: input.description, updatedAt: new Date() };
    if (input.id) {
      if (input.parentId === input.id) throw new Error("Kategori kendi üst kategorisi olamaz.");
      await tx.update(c).set(values).where(eq(c.id, input.id));
      return { id: input.id };
    }
    const [r] = await tx.insert(c).values({ tenantId, ...values }).returning({ id: c.id });
    return { id: r.id };
  });
}

export async function deleteAffiliateCategory(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.affiliateCategories).where(eq(schema.affiliateCategories.id, id)));
}

/** Breadcrumb yolunu (["Ofis Ürünleri","Yazıcılar"]) ağaca yazar, yaprak kategorinin id'sini döndürür. */
export async function ensureAffiliateCategoryPath(tenantId: string, path: string[], source = "amazon"): Promise<string | null> {
  const names = path.map((s) => s.trim()).filter(Boolean).slice(0, 8);
  if (!names.length) return null;
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateCategories;
    let parentId: string | null = null;
    for (const name of names) {
      const parentCond: SQL = parentId ? eq(c.parentId, parentId) : sql`${c.parentId} is null`;
      const found: { id: string }[] = await tx.select({ id: c.id }).from(c).where(and(parentCond, sql`lower(${c.name}) = lower(${name})`)).limit(1);
      if (found[0]) { parentId = found[0].id; continue; }
      const inserted: { id: string }[] = await tx.insert(c).values({ tenantId, parentId, name, slug: affiliateSlug(name), source }).onConflictDoNothing().returning({ id: c.id });
      if (inserted[0]) { parentId = inserted[0].id; continue; }
      const again = await tx.select({ id: c.id }).from(c).where(and(parentCond, sql`lower(${c.name}) = lower(${name})`)).limit(1);
      parentId = again[0]?.id ?? null;
      if (!parentId) return null;
    }
    return parentId;
  });
}

// ── Markalar ────────────────────────────────────────────────────────────────

export interface AffiliateBrandRow { id: string; name: string; slug: string; logoUrl: string; website: string; description: string; productCount: number; updatedAt: Date }
export async function listAffiliateBrands(tenantId: string): Promise<AffiliateBrandRow[]> {
  return withTenant(tenantId, async (tx) => {
    const b = schema.affiliateBrands;
    return tx.select({
      id: b.id, name: b.name, slug: b.slug, logoUrl: b.logoUrl, website: b.website, description: b.description, updatedAt: b.updatedAt,
      productCount: sql<number>`(select count(*)::int from affiliate_products ap where ap.brand_id = affiliate_brands.id)`,
    }).from(b).orderBy(asc(b.name));
  });
}

export interface AffiliateBrandInput { id?: string; name: string; slug?: string; logoUrl: string; website: string; description: string }
export async function saveAffiliateBrand(tenantId: string, input: AffiliateBrandInput): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const b = schema.affiliateBrands;
    const values = { name: input.name, slug: input.slug?.trim() || affiliateSlug(input.name), logoUrl: input.logoUrl, website: input.website, description: input.description, updatedAt: new Date() };
    if (input.id) {
      await tx.update(b).set(values).where(eq(b.id, input.id));
      return { id: input.id };
    }
    const [r] = await tx.insert(b).values({ tenantId, ...values }).returning({ id: b.id });
    return { id: r.id };
  });
}

export async function deleteAffiliateBrand(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.affiliateBrands).where(eq(schema.affiliateBrands.id, id)));
}

export async function ensureAffiliateBrand(tenantId: string, name: string): Promise<string | null> {
  const n = name.trim();
  if (!n) return null;
  return withTenant(tenantId, async (tx) => {
    const b = schema.affiliateBrands;
    const found = await tx.select({ id: b.id }).from(b).where(sql`lower(${b.name}) = lower(${n})`).limit(1);
    if (found[0]) return found[0].id;
    const [r] = await tx.insert(b).values({ tenantId, name: n, slug: affiliateSlug(n) }).onConflictDoNothing().returning({ id: b.id });
    if (r) return r.id;
    const again = await tx.select({ id: b.id }).from(b).where(sql`lower(${b.name}) = lower(${n})`).limit(1);
    return again[0]?.id ?? null;
  });
}

// ── Ürünler ─────────────────────────────────────────────────────────────────

export interface AffiliateProductListRow {
  id: string; title: string; marketplace: string; externalId: string; sourceUrl: string; image: string | null;
  price: string | null; currency: string | null; rating: string | null; reviewCount: number | null; savedReviews: number; hasInsights: boolean;
  videoCount: number; categoryId: string | null; categoryName: string | null; brandId: string | null; brandName: string | null;
  platformName: string | null; status: string; scrapeStatus: string; scrapeError: string | null; scrapedAt: Date | null; createdAt: Date;
  unavailableSince: Date | null;
}
export async function listAffiliateProducts(tenantId: string): Promise<AffiliateProductListRow[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliateProducts;
    return tx.select({
      id: p.id, title: p.title, marketplace: p.marketplace, externalId: p.externalId, sourceUrl: p.sourceUrl,
      image: sql<string | null>`${p.images}->>0`, price: p.price, currency: p.currency, rating: p.rating, reviewCount: p.reviewCount,
      savedReviews: sql<number>`(select count(*)::int from affiliate_reviews r where r.product_id = affiliate_products.id)`,
      videoCount: sql<number>`jsonb_array_length(${p.videos})`,
      hasInsights: sql<boolean>`(${p.reviewInsights} is not null)`,
      categoryId: p.categoryId, categoryName: schema.affiliateCategories.name,
      brandId: p.brandId, brandName: schema.affiliateBrands.name, platformName: schema.affiliatePlatforms.name,
      status: p.status, scrapeStatus: p.scrapeStatus, scrapeError: p.scrapeError, scrapedAt: p.scrapedAt, createdAt: p.createdAt,
      unavailableSince: p.unavailableSince,
    }).from(p)
      .leftJoin(schema.affiliateCategories, eq(schema.affiliateCategories.id, p.categoryId))
      .leftJoin(schema.affiliateBrands, eq(schema.affiliateBrands.id, p.brandId))
      .leftJoin(schema.affiliatePlatforms, eq(schema.affiliatePlatforms.id, p.platformId))
      .orderBy(desc(p.createdAt));
  });
}

export type AffiliateProductRow = typeof schema.affiliateProducts.$inferSelect;
export interface AffiliateProductDetail { product: AffiliateProductRow; platform: AffiliatePlatformRow | null; brandName: string | null; reviews: AffiliateReviewRow[] }
export async function getAffiliateProduct(tenantId: string, id: string): Promise<AffiliateProductDetail | null> {
  return withTenant(tenantId, async (tx) => {
    const [product] = await tx.select().from(schema.affiliateProducts).where(eq(schema.affiliateProducts.id, id)).limit(1);
    if (!product) return null;
    const platform = product.platformId
      ? (await tx.select().from(schema.affiliatePlatforms).where(eq(schema.affiliatePlatforms.id, product.platformId)).limit(1))[0] ?? null
      : null;
    const reviews = await tx.select().from(schema.affiliateReviews).where(eq(schema.affiliateReviews.productId, id))
      .orderBy(desc(schema.affiliateReviews.helpfulVotes), asc(schema.affiliateReviews.createdAt));
    const brandName = product.brandId
      ? (await tx.select({ name: schema.affiliateBrands.name }).from(schema.affiliateBrands).where(eq(schema.affiliateBrands.id, product.brandId)).limit(1))[0]?.name ?? null
      : null;
    return { product, platform, brandName, reviews };
  });
}

/** Link eklenince kayıt açar; aynı ürün (marketplace + ASIN) zaten varsa onu döndürür (created=false). */
export async function createAffiliateProduct(tenantId: string, input: { marketplace: string; externalId: string; sourceUrl: string; platformId: string | null }): Promise<{ id: string; created: boolean }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliateProducts;
    const [r] = await tx.insert(p).values({ tenantId, ...input }).onConflictDoNothing().returning({ id: p.id });
    if (r) return { id: r.id, created: true };
    const [ex] = await tx.select({ id: p.id }).from(p).where(and(eq(p.marketplace, input.marketplace), eq(p.externalId, input.externalId))).limit(1);
    return { id: ex.id, created: false };
  });
}

export interface AffiliateScrapeData {
  title: string; price: number | null; listPrice: number | null; currency: string | null; rating: number | null; reviewCount: number | null;
  availability: string | null; rawBrand: string | null; categoryPath: string[]; images: string[]; videos: AffiliateVideo[];
  features: string[]; specs: AffiliateSpec[]; description: string; reviewInsights: AffiliateReviewInsights | null;
  /** Sayfa "şu anda mevcut değil" diyor (0187). */
  unavailable?: boolean;
}
export interface AffiliateReviewInput {
  externalId: string; author: string; rating: number | null; title: string; body: string; reviewDate: string;
  verified: boolean; helpfulVotes: number; images: string[];
}

/**
 * Scraper sonucunu yazar. `data` null ise (yalnız yorum sayfası HTML'i) ürün alanlarına dokunulmaz.
 * Boş gelen liste alanları (görsel/video/özellik) mevcut veriyi SİLMEZ — sayfa kısmi geldiyse eldekini korur.
 * Kategori/marka yalnız ürüne henüz atanmamışsa doldurulur (kullanıcı seçimini ezmez).
 */
export async function saveAffiliateScrape(tenantId: string, productId: string, input: {
  data: AffiliateScrapeData | null; reviews: AffiliateReviewInput[]; status: AffiliateScrapeStatus; error: string | null;
  categoryId?: string | null; brandId?: string | null;
}): Promise<{ reviewsAdded: number; reviewsTotal: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliateProducts;
    const [cur] = await tx.select().from(p).where(eq(p.id, productId)).limit(1);
    if (!cur) throw new Error("Ürün bulunamadı.");
    const d = input.data;
    const patch: Partial<typeof p.$inferInsert> = { scrapeStatus: input.status, scrapeError: input.error, scrapedAt: new Date(), updatedAt: new Date() };
    if (d) {
      Object.assign(patch, {
        title: d.title || cur.title,
        price: d.price != null ? String(d.price) : cur.price,
        listPrice: d.listPrice != null ? String(d.listPrice) : cur.listPrice,
        currency: d.currency ?? cur.currency,
        rating: d.rating != null ? String(d.rating) : cur.rating,
        reviewCount: d.reviewCount ?? cur.reviewCount,
        availability: d.availability ?? cur.availability,
        rawBrand: d.rawBrand ?? cur.rawBrand,
        categoryPath: d.categoryPath.length ? d.categoryPath : cur.categoryPath,
        images: d.images.length ? d.images : cur.images,
        videos: d.videos.length ? d.videos : cur.videos,
        features: d.features.length ? d.features : cur.features,
        specs: d.specs.length ? d.specs : cur.specs,
        description: d.description || cur.description,
        reviewInsights: d.reviewInsights ?? cur.reviewInsights,
        unavailableSince: d.unavailable ? (cur.unavailableSince ?? new Date()) : null,
        dataUpdatedAt: new Date(),
      });
      if (!cur.categoryId && input.categoryId) patch.categoryId = input.categoryId;
      if (!cur.brandId && input.brandId) patch.brandId = input.brandId;
    }
    await tx.update(p).set(patch).where(eq(p.id, productId));

    const r = schema.affiliateReviews;
    let reviewsAdded = 0;
    for (const rv of input.reviews) {
      const [ins] = await tx.insert(r).values({
        tenantId, productId, externalId: rv.externalId, author: rv.author, rating: rv.rating != null ? String(rv.rating) : null,
        title: rv.title, body: rv.body, reviewDate: rv.reviewDate, verified: rv.verified, helpfulVotes: rv.helpfulVotes, images: rv.images,
      }).onConflictDoUpdate({
        target: [r.productId, r.externalId],
        // is_selected (kullanıcı seçimi) korunur; metin/oy güncellenir.
        set: { author: rv.author, rating: rv.rating != null ? String(rv.rating) : null, title: rv.title, body: rv.body, reviewDate: rv.reviewDate,
          verified: rv.verified, helpfulVotes: rv.helpfulVotes, images: rv.images, updatedAt: new Date() },
      }).returning({ inserted: sql<boolean>`(xmax = 0)` });
      if (ins?.inserted) reviewsAdded++;
    }
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(r).where(eq(r.productId, productId));
    return { reviewsAdded, reviewsTotal: n };
  });
}

export async function updateAffiliateProduct(tenantId: string, id: string, patch: { title?: string; categoryId?: string | null; brandId?: string | null; platformId?: string | null; status?: AffiliateProductStatus }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.affiliateProducts).set({ ...patch, updatedAt: new Date() }).where(eq(schema.affiliateProducts.id, id)));
}

export async function deleteAffiliateProduct(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.affiliateProducts).where(eq(schema.affiliateProducts.id, id)));
}

export async function setAffiliateReviewSelected(tenantId: string, reviewId: string, selected: boolean): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.affiliateReviews).set({ isSelected: selected, updatedAt: new Date() }).where(eq(schema.affiliateReviews.id, reviewId)));
}

export async function deleteAffiliateReview(tenantId: string, reviewId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.affiliateReviews).where(eq(schema.affiliateReviews.id, reviewId)));
}

// ── Hesap ayarları (0183) ───────────────────────────────────────────────────

export type AffiliateScrapeMode = "auto" | "always";
/** Ekrana giden hâl: token asla dönmez, yalnız varlığı + son 4 hanesi. */
export interface AffiliateSettingsView {
  amazonTag: string; hasToken: boolean; tokenHint: string; scrapeMode: AffiliateScrapeMode; scrapeSuper: boolean; usageMonth: string; usageCredits: number;
  autoRefresh: boolean; refreshDays: number; refreshDailyLimit: number; refreshHour: number;
}
/** Sunucu içi (scraper) hâl: çözülmüş token. */
export interface AffiliateScraperConfig { amazonTag: string; token: string | null; mode: AffiliateScrapeMode; useSuper: boolean }

const istanbulMonth = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7);

async function settingsRow(tenantId: string) {
  return withTenant(tenantId, async (tx) => (await tx.select().from(schema.affiliateSettings).limit(1))[0] ?? null);
}

export async function getAffiliateSettings(tenantId: string): Promise<AffiliateSettingsView> {
  const r = await settingsRow(tenantId);
  let hint = "";
  if (r?.scrapedoTokenEnc) { try { hint = decryptSecret(r.scrapedoTokenEnc).slice(-4); } catch { hint = "????"; } }
  const month = istanbulMonth();
  return {
    amazonTag: r?.amazonTag ?? "", hasToken: !!r?.scrapedoTokenEnc, tokenHint: hint,
    scrapeMode: (r?.scrapeMode as AffiliateScrapeMode) ?? "auto", scrapeSuper: r?.scrapeSuper ?? false,
    usageMonth: month, usageCredits: r?.usageMonth === month ? r.usageCredits : 0,
    autoRefresh: r?.autoRefresh ?? false, refreshDays: r?.refreshDays ?? 7, refreshDailyLimit: r?.refreshDailyLimit ?? 20, refreshHour: r?.refreshHour ?? 5,
  };
}

export async function getAffiliateScraperConfig(tenantId: string): Promise<AffiliateScraperConfig> {
  const r = await settingsRow(tenantId);
  let token: string | null = null;
  if (r?.scrapedoTokenEnc) { try { token = decryptSecret(r.scrapedoTokenEnc); } catch { token = null; } }
  return { amazonTag: r?.amazonTag ?? "", token, mode: (r?.scrapeMode as AffiliateScrapeMode) ?? "auto", useSuper: r?.scrapeSuper ?? false };
}

/** token: undefined = değiştirme, "" = sil, dolu = şifreleyip yaz. */
export async function saveAffiliateSettings(tenantId: string, input: {
  amazonTag?: string; token?: string; scrapeMode?: AffiliateScrapeMode; scrapeSuper?: boolean;
  autoRefresh?: boolean; refreshDays?: number; refreshDailyLimit?: number; refreshHour?: number;
}): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const s = schema.affiliateSettings;
    const set: Partial<typeof s.$inferInsert> = { updatedAt: new Date() };
    if (input.amazonTag !== undefined) set.amazonTag = input.amazonTag;
    if (input.token !== undefined) set.scrapedoTokenEnc = input.token ? encryptSecret(input.token) : null;
    if (input.scrapeMode !== undefined) set.scrapeMode = input.scrapeMode;
    if (input.scrapeSuper !== undefined) set.scrapeSuper = input.scrapeSuper;
    if (input.autoRefresh !== undefined) set.autoRefresh = input.autoRefresh;
    if (input.refreshDays !== undefined) set.refreshDays = input.refreshDays;
    if (input.refreshDailyLimit !== undefined) set.refreshDailyLimit = input.refreshDailyLimit;
    if (input.refreshHour !== undefined) set.refreshHour = input.refreshHour;
    await tx.insert(s).values({ tenantId, ...set }).onConflictDoUpdate({ target: s.tenantId, set });
  });
}

/** scrape.do kredisi sayacı (ay İstanbul saatine göre döner). */
export async function addAffiliateScrapeUsage(tenantId: string, credits: number): Promise<void> {
  const month = istanbulMonth();
  await withTenant(tenantId, (tx) => tx.insert(schema.affiliateSettings).values({ tenantId, usageMonth: month, usageCredits: credits })
    .onConflictDoUpdate({
      target: schema.affiliateSettings.tenantId,
      set: {
        usageCredits: sql`case when ${schema.affiliateSettings.usageMonth} = ${month} then ${schema.affiliateSettings.usageCredits} + ${credits} else ${credits} end`,
        usageMonth: month,
      },
    }));
}

// ── Yayınlar (0184) ─────────────────────────────────────────────────────────

export type AffiliatePublicationStatus = "published" | "error" | "removed";
export type AffiliatePublicationRow = typeof schema.affiliatePublications.$inferSelect;
export interface AffiliatePublicationListRow {
  id: string; productId: string; channelId: string; channelName: string; storeUrl: string; title: string; image: string | null;
  externalId: string; marketplace: string; wooProductId: number | null; status: string; lastError: string | null;
  publishedAt: Date | null; updatedAt: Date;
}

/** Yayın listesi (isteğe bağlı ürün süzgeci). Kaldırılanlar da döner (durum sütunu). */
export async function listAffiliatePublications(tenantId: string, productId?: string): Promise<AffiliatePublicationListRow[]> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.affiliatePublications;
    const p = schema.affiliateProducts;
    const c = schema.channels;
    return tx.select({
      id: a.id, productId: a.productId, channelId: a.channelId, channelName: c.name, storeUrl: c.storeUrl,
      title: p.title, image: sql<string | null>`${p.images}->>0`, externalId: p.externalId, marketplace: p.marketplace,
      wooProductId: a.wooProductId, status: a.status, lastError: a.lastError, publishedAt: a.publishedAt, updatedAt: a.updatedAt,
    }).from(a)
      .innerJoin(p, eq(p.id, a.productId))
      .innerJoin(c, eq(c.id, a.channelId))
      .where(productId ? eq(a.productId, productId) : sql`true`)
      .orderBy(desc(a.updatedAt));
  });
}

export async function getAffiliatePublication(tenantId: string, productId: string, channelId: string): Promise<AffiliatePublicationRow | null> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.affiliatePublications;
    return (await tx.select().from(a).where(and(eq(a.productId, productId), eq(a.channelId, channelId))).limit(1))[0] ?? null;
  });
}

/** Yayın sonucunu yazar (yoksa açar). Hata yazımında woo_product_id korunur (null geçilmezse). */
export async function saveAffiliatePublication(tenantId: string, input: {
  productId: string; channelId: string; status: AffiliatePublicationStatus; wooProductId?: number | null; error?: string | null; imagesHash?: string | null;
}): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const a = schema.affiliatePublications;
    const now = new Date();
    const set: Partial<typeof a.$inferInsert> = { status: input.status, lastError: input.error ?? null, updatedAt: now };
    if (input.wooProductId !== undefined) set.wooProductId = input.wooProductId;
    if (input.imagesHash !== undefined) set.imagesHash = input.imagesHash;
    if (input.status === "published") set.publishedAt = now;
    await tx.insert(a).values({ tenantId, productId: input.productId, channelId: input.channelId, ...set })
      .onConflictDoUpdate({ target: [a.productId, a.channelId], set });
  });
}

/** Yayın bölümü ayrıntısı: kategorinin kökten yaprağa zinciri (sitede ağaç kurmak için). */
export async function affiliateCategoryChain(tenantId: string, categoryId: string | null): Promise<{ id: string; name: string }[]> {
  if (!categoryId) return [];
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateCategories;
    const chain: { id: string; name: string }[] = [];
    let cur: string | null = categoryId;
    for (let i = 0; cur && i < 10; i++) {
      const [row] = await tx.select({ id: c.id, name: c.name, parentId: c.parentId }).from(c).where(eq(c.id, cur)).limit(1);
      if (!row || chain.some((x) => x.id === row.id)) break;
      chain.unshift({ id: row.id, name: row.name });
      cur = row.parentId;
    }
    return chain;
  });
}

// ── İçerikler (0185) ────────────────────────────────────────────────────────

export type AffiliateContentKind = "page" | "youtube";
export type AffiliateContentRow = typeof schema.affiliateContents.$inferSelect;

export async function listAffiliateContents(tenantId: string, productId?: string): Promise<AffiliateContentRow[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateContents;
    return tx.select().from(c).where(productId ? eq(c.productId, productId) : sql`true`).orderBy(desc(c.updatedAt));
  });
}

/** İçerik özeti (liste ekranı): ürün başına hangi dil/tür var. Büyük data alanı çekilmez. */
export async function listAffiliateContentIndex(tenantId: string): Promise<{ productId: string; lang: string; kind: string; edited: boolean; updatedAt: Date }[]> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateContents;
    return tx.select({ productId: c.productId, lang: c.lang, kind: c.kind, edited: c.edited, updatedAt: c.updatedAt }).from(c);
  });
}

export async function getAffiliateContent(tenantId: string, productId: string, lang: string, kind: AffiliateContentKind): Promise<AffiliateContentRow | null> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.affiliateContents;
    return (await tx.select().from(c).where(and(eq(c.productId, productId), eq(c.lang, lang), eq(c.kind, kind))).limit(1))[0] ?? null;
  });
}

export async function saveAffiliateContent(tenantId: string, input: { productId: string; lang: string; kind: AffiliateContentKind; data: Record<string, unknown>; model?: string | null; edited: boolean }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const c = schema.affiliateContents;
    const set = { data: input.data, edited: input.edited, updatedAt: new Date(), ...(input.model !== undefined ? { model: input.model } : {}) };
    await tx.insert(c).values({ tenantId, productId: input.productId, lang: input.lang, kind: input.kind, ...set })
      .onConflictDoUpdate({ target: [c.productId, c.lang, c.kind], set });
  });
}

export async function deleteAffiliateContent(tenantId: string, productId: string, lang: string, kind: AffiliateContentKind): Promise<void> {
  await withTenant(tenantId, (tx) => {
    const c = schema.affiliateContents;
    return tx.delete(c).where(and(eq(c.productId, productId), eq(c.lang, lang), eq(c.kind, kind)));
  });
}

// ── Tıklamalar (0186) ───────────────────────────────────────────────────────

/** Tıklama +1 (gün İstanbul saatine göre). Ürün/site bu tenant'a ait değilse RLS/FK reddeder → false. */
export async function recordAffiliateClick(tenantId: string, productId: string, channelId: string, device: "m" | "d"): Promise<boolean> {
  try {
    await withTenant(tenantId, async (tx) => {
      const c = schema.affiliateClicks;
      await tx.insert(c).values({ tenantId, productId, channelId, device, clicks: 1, day: sql`(now() at time zone 'Europe/Istanbul')::date` })
        .onConflictDoUpdate({ target: [c.productId, c.channelId, c.day, c.device], set: { clicks: sql`${c.clicks} + 1` } });
    });
    return true;
  } catch { return false; }
}

export interface AffiliateClickStats {
  total: number; prevTotal: number; mobile: number;
  daily: { day: string; clicks: number }[];
  products: { id: string; title: string; image: string | null; clicks: number; categoryName: string | null; brandName: string | null }[];
  sites: { id: string; name: string; clicks: number }[];
  categories: { name: string; clicks: number }[];
  brands: { name: string; clicks: number }[];
  publishedCount: number; clickedCount: number;
}

/** Son N gün (bugün dahil) tıklama özeti + önceki eşit dönem toplamı (karşılaştırma). */
export async function affiliateClickStats(tenantId: string, days: number): Promise<AffiliateClickStats> {
  const n = Math.max(1, Math.min(365, Math.floor(days)));
  return withTenant(tenantId, async (tx) => {
    const since = sql`((now() at time zone 'Europe/Istanbul')::date - ${n - 1}::int)`;
    const prevSince = sql`((now() at time zone 'Europe/Istanbul')::date - ${2 * n - 1}::int)`;
    const run = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => {
      const r = (await tx.execute(q)) as unknown as { rows?: T[] } & T[];
      return r.rows ?? r;
    };
    const [tot] = await run<{ total: number; mobile: number }>(sql`select coalesce(sum(clicks),0)::int as total, coalesce(sum(clicks) filter (where device = 'm'),0)::int as mobile from affiliate_clicks where day >= ${since}`);
    const [prev] = await run<{ total: number }>(sql`select coalesce(sum(clicks),0)::int as total from affiliate_clicks where day >= ${prevSince} and day < ${since}`);
    const daily = await run<{ day: string; clicks: number }>(sql`
      select to_char(d::date, 'YYYY-MM-DD') as day, coalesce(sum(c.clicks),0)::int as clicks
      from generate_series(${since}, (now() at time zone 'Europe/Istanbul')::date, interval '1 day') d
      left join affiliate_clicks c on c.day = d::date group by d order by d`);
    const products = await run<AffiliateClickStats["products"][number]>(sql`
      select p.id, p.title, p.images->>0 as image, sum(c.clicks)::int as clicks, cat.name as "categoryName", b.name as "brandName"
      from affiliate_clicks c join affiliate_products p on p.id = c.product_id
      left join affiliate_categories cat on cat.id = p.category_id left join affiliate_brands b on b.id = p.brand_id
      where c.day >= ${since} group by p.id, cat.name, b.name order by clicks desc limit 50`);
    const sites = await run<AffiliateClickStats["sites"][number]>(sql`
      select ch.id, ch.name, sum(c.clicks)::int as clicks from affiliate_clicks c join channels ch on ch.id = c.channel_id
      where c.day >= ${since} group by ch.id order by clicks desc`);
    const categories = await run<{ name: string; clicks: number }>(sql`
      select coalesce(cat.name, '—') as name, sum(c.clicks)::int as clicks from affiliate_clicks c join affiliate_products p on p.id = c.product_id
      left join affiliate_categories cat on cat.id = p.category_id where c.day >= ${since} group by 1 order by clicks desc limit 15`);
    const brands = await run<{ name: string; clicks: number }>(sql`
      select coalesce(b.name, '—') as name, sum(c.clicks)::int as clicks from affiliate_clicks c join affiliate_products p on p.id = c.product_id
      left join affiliate_brands b on b.id = p.brand_id where c.day >= ${since} group by 1 order by clicks desc limit 15`);
    const [cov] = await run<{ published: number; clicked: number }>(sql`
      select (select count(distinct product_id)::int from affiliate_publications where status = 'published') as published,
             (select count(distinct product_id)::int from affiliate_clicks where day >= ${since}) as clicked`);
    return {
      total: tot?.total ?? 0, mobile: tot?.mobile ?? 0, prevTotal: prev?.total ?? 0, daily, products, sites, categories, brands,
      publishedCount: cov?.published ?? 0, clickedCount: cov?.clicked ?? 0,
    };
  });
}

// ── Otomatik tazeleme (0187) ────────────────────────────────────────────────

/** WORKER (RLS-bypass): otomatik tazelemesi açık tenant'lar. */
export async function listAffiliateRefreshTenants(): Promise<{ tenantId: string; refreshDays: number; dailyLimit: number; hour: number }[]> {
  const rows = (await getDb().execute(sql`select tenant_id, refresh_days, refresh_daily_limit, refresh_hour from affiliate_settings where auto_refresh = true`)) as unknown as
    { tenant_id: string; refresh_days: number; refresh_daily_limit: number; refresh_hour: number }[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), refreshDays: Number(r.refresh_days), dailyLimit: Number(r.refresh_daily_limit), hour: Number(r.refresh_hour) }));
}

/** Tazelenmesi gereken ürünler: arşivde değil, son toplama N günden eski (yayında olanlar önce). */
export async function listAffiliateProductsToRefresh(tenantId: string, olderThanDays: number, limit: number): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliateProducts;
    const rows = await tx.select({ id: p.id }).from(p)
      .where(sql`${p.status} <> 'archived' and (${p.scrapedAt} is null or ${p.scrapedAt} < now() - make_interval(days => ${olderThanDays}))`)
      .orderBy(sql`(exists (select 1 from affiliate_publications a where a.product_id = ${p.id} and a.status = 'published')) desc`, sql`${p.scrapedAt} asc nulls first`)
      .limit(limit);
    return rows.map((r) => r.id);
  });
}

/** Amazon'da ürün sayfası yok (404): kaldırıldı say. */
export async function markAffiliateUnavailable(tenantId: string, productId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.affiliateProducts)
    .set({ unavailableSince: sql`coalesce(${schema.affiliateProducts.unavailableSince}, now())`, updatedAt: new Date() })
    .where(eq(schema.affiliateProducts.id, productId)));
}

// ───────────────────────── Trend Ürün Keşfi (0189) ─────────────────────────

export interface AffiliateTrendSnapshot {
  id: string; marketplace: string; list: string; category: string;
  items: import("./schema/affiliate").AffiliateTrendItem[]; departments: { slug: string; name: string }[];
  via: string | null; fetchedAt: Date;
}
const trendKey = (marketplace: string, list: string, category: string) => {
  const t = schema.affiliateTrendSnapshots;
  return and(eq(t.marketplace, marketplace), eq(t.list, list), eq(t.category, category));
};

/** Listenin en yeni görüntüsü; `before` verilirse o andan ÖNCEKİ en yeni görüntü ("listeye yeni giren" kıyası). */
export async function getAffiliateTrendSnapshot(tenantId: string, marketplace: string, list: string, category: string, before?: Date): Promise<AffiliateTrendSnapshot | null> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.affiliateTrendSnapshots;
    const conds = [trendKey(marketplace, list, category)!];
    if (before) conds.push(sql`${t.fetchedAt} <= ${before.toISOString()}::timestamptz`);
    const [row] = await tx.select().from(t).where(and(...conds)).orderBy(desc(t.fetchedAt)).limit(1);
    return row ? { id: row.id, marketplace: row.marketplace, list: row.list, category: row.category, items: row.items, departments: row.departments, via: row.via, fetchedAt: row.fetchedAt } : null;
  });
}

/** Yeni görüntüyü kaydet; liste başına son 30 görüntü tutulur. */
export async function saveAffiliateTrendSnapshot(tenantId: string, s: Omit<AffiliateTrendSnapshot, "id" | "fetchedAt">): Promise<AffiliateTrendSnapshot> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.affiliateTrendSnapshots;
    const [row] = await tx.insert(t).values({ tenantId, marketplace: s.marketplace, list: s.list, category: s.category, items: s.items, departments: s.departments, via: s.via }).returning();
    await tx.execute(sql`delete from affiliate_trend_snapshots where id in (
      select id from affiliate_trend_snapshots where marketplace = ${s.marketplace} and list = ${s.list} and category = ${s.category}
      order by fetched_at desc offset 30)`);
    return { id: row.id, marketplace: row.marketplace, list: row.list, category: row.category, items: row.items, departments: row.departments, via: row.via, fetchedAt: row.fetchedAt };
  });
}

/** Bu pazaryerinde zaten eklenmiş ASIN → ürün id (trend listesinde "Eklendi" rozeti). */
export async function affiliateAsinsFor(tenantId: string, marketplace: string, asins: string[]): Promise<Record<string, string>> {
  if (!asins.length) return {};
  return withTenant(tenantId, async (tx) => {
    const p = schema.affiliateProducts;
    const rows = await tx.select({ id: p.id, asin: p.externalId }).from(p)
      .where(and(eq(p.marketplace, marketplace), sql`${p.externalId} in (${sql.join(asins.slice(0, 300).map((a) => sql`${a}`), sql`, `)})`));
    return Object.fromEntries(rows.map((r) => [r.asin, r.id]));
  });
}
