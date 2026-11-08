import { pgTable, uuid, text, integer, boolean, numeric, timestamp, jsonb, date, index, uniqueIndex, primaryKey, type AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** Affiliate Marketing (0181). Ürünler MSC'den BAĞIMSIZDIR: stok bizim değil, alışveriş platformdaki ürüne gider. */

/** Kaynak platform (Amazon TR/US/DE…): ürün linkinin alan adı + affiliate takip etiketi (ör. Amazon "tag"). */
export const affiliatePlatforms = pgTable("affiliate_platforms", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("amazon"),
  name: text("name").notNull(),
  domain: text("domain").notNull(), // ör. amazon.com.tr (www'suz)
  trackingTag: text("tracking_tag").notNull().default(""),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_platforms_uniq").on(t.tenantId, t.kind, sql`lower(${t.domain})`),
}));

/** Affiliate kategori ağacı (platformun breadcrumb'ından otomatik ya da elle). */
export const affiliateCategories = pgTable("affiliate_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id").references((): AnyPgColumn => affiliateCategories.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().default(""),
  description: text("description").notNull().default(""),
  source: text("source").notNull().default("manual"), // manual | amazon
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_categories_uniq").on(t.tenantId, sql`COALESCE(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`, sql`lower(${t.name})`),
}));

export const affiliateBrands = pgTable("affiliate_brands", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().default(""),
  logoUrl: text("logo_url").notNull().default(""),
  website: text("website").notNull().default(""),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_brands_uniq").on(t.tenantId, sql`lower(${t.name})`),
}));

export interface AffiliateVideo { url: string; thumb?: string; title?: string }
/**
 * Affiliate ürünün PivoXML'deki KENDİ videosu (0194; AI ile üretilen ya da sonradan eklenen). Dosya `/uploads/videos/v-….mp4`
 * (yayında sitenin medyasına indirilir), poster = kapak karesi. `jobId` = üreten AI video işi; ileride YouTube'a yüklenince
 * aynı işin `{kind:"youtube", id, jobId}` kaydı eklenebilir (dosya kaydı kalır ya da değiştirilir).
 */
export type AffiliateOwnVideo =
  | { kind: "file"; url: string; name: string; size: number; mime: string; title?: string; poster?: string | null; jobId?: string }
  | { kind: "youtube"; id: string; title?: string; jobId?: string };
export interface AffiliateSpec { name: string; value: string }
/** Amazon "Customers say" AI özeti başlığı (0182). positive = olumlu değinme sayısı, percent = başlığın yorumlardaki payı. */
export interface AffiliateInsightAspect {
  label: string; sentiment: "positive" | "negative" | "mixed" | string; mentions: number | null; positive: number | null;
  percent: number | null; summary: string; snippets: string[]; images: string[];
}
export interface AffiliateReviewInsights { summary: string; aspects: AffiliateInsightAspect[] }

/** Link ile eklenen ürün: (tenant, marketplace, external_id=ASIN) tekil; scraper verisi burada. */
export const affiliateProducts = pgTable("affiliate_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  platformId: uuid("platform_id").references(() => affiliatePlatforms.id, { onDelete: "set null" }),
  categoryId: uuid("category_id").references(() => affiliateCategories.id, { onDelete: "set null" }),
  brandId: uuid("brand_id").references(() => affiliateBrands.id, { onDelete: "set null" }),
  marketplace: text("marketplace").notNull(), // alan adı, ör. amazon.com.tr
  externalId: text("external_id").notNull(), // Amazon ASIN
  sourceUrl: text("source_url").notNull(),
  title: text("title").notNull().default(""),
  price: numeric("price", { precision: 14, scale: 2 }),
  listPrice: numeric("list_price", { precision: 14, scale: 2 }),
  currency: text("currency"),
  rating: numeric("rating", { precision: 3, scale: 2 }),
  reviewCount: integer("review_count"),
  availability: text("availability"),
  rawBrand: text("raw_brand"),
  categoryPath: jsonb("category_path").$type<string[]>().notNull().default([]),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  videos: jsonb("videos").$type<AffiliateVideo[]>().notNull().default([]),
  /** PivoXML'de üretilen/eklenen videolar (0194). Tazeleme DOKUNMAZ; yayında `_pa_videos`'un başına eklenir. */
  ownVideos: jsonb("own_videos").$type<AffiliateOwnVideo[]>().notNull().default([]),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  specs: jsonb("specs").$type<AffiliateSpec[]>().notNull().default([]),
  description: text("description").notNull().default(""),
  /** Bu ürün başka bir ürünün TEKLİFİ (0192): ana ürün içerik/görsel/özellik kaynağıdır; teklif yalnız platform + ortaklık
   *  bağlantısı + tıklama. Tek düzey (teklifin teklifi olmaz — uygulama denetler); ana ürün silinirse bağımsız ürüne döner. */
  primaryId: uuid("primary_id").references((): AnyPgColumn => affiliateProducts.id, { onDelete: "set null" }),
  /** İlanın dili (Etsy listing.language / eBay pazarı; 0192). Amazon'da boş (pazaryerinden çıkarılır). */
  lang: text("lang"),
  /** Platformun verdiği hazır ortaklık bağlantısı (eBay itemAffiliateWebUrl; 0192). */
  affiliateUrl: text("affiliate_url"),
  reviewInsights: jsonb("review_insights").$type<AffiliateReviewInsights>(),
  unavailableSince: timestamp("unavailable_since", { withTimezone: true }), // Amazon'da kalktı / satışta değil (0187)
  dataUpdatedAt: timestamp("data_updated_at", { withTimezone: true }), // veri gerçekten tazelendi (sitede "son güncelleme"); scrapedAt = son deneme
  status: text("status").notNull().default("draft"), // draft | ready | archived
  scrapeStatus: text("scrape_status").notNull().default("pending"), // pending | ok | partial | blocked | error
  scrapeError: text("scrape_error"),
  scrapedAt: timestamp("scraped_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_products_uniq").on(t.tenantId, t.marketplace, t.externalId),
  byCategory: index("affiliate_products_category_idx").on(t.tenantId, t.categoryId),
  byBrand: index("affiliate_products_brand_idx").on(t.tenantId, t.brandId),
  byPrimary: index("affiliate_products_primary_idx").on(t.tenantId, t.primaryId).where(sql`${t.primaryId} is not null`),
  // CHECK (primary_id IS NULL OR primary_id <> id) — migration 0192 (affiliate_products_primary_not_self).
}));

/** Platformdan çekilen müşteri yorumu; is_selected = içerik üretiminde kullanılsın mı. */
export const affiliateReviews = pgTable("affiliate_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => affiliateProducts.id, { onDelete: "cascade" }),
  externalId: text("external_id").notNull(),
  author: text("author").notNull().default(""),
  rating: numeric("rating", { precision: 2, scale: 1 }),
  title: text("title").notNull().default(""),
  body: text("body").notNull().default(""),
  reviewDate: text("review_date").notNull().default(""),
  verified: boolean("verified").notNull().default(false),
  helpfulVotes: integer("helpful_votes").notNull().default(0),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  isSelected: boolean("is_selected").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_reviews_uniq").on(t.productId, t.externalId),
  byTenant: index("affiliate_reviews_tenant_idx").on(t.tenantId, t.productId),
}));

/** Affiliate hesap ayarları (0183): varsayılan Amazon Ortaklık kimliği + veri toplama sağlayıcısı. */
export const affiliateSettings = pgTable("affiliate_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  amazonTag: text("amazon_tag").notNull().default(""),
  scrapedoTokenEnc: text("scrapedo_token_enc"),
  scrapeMode: text("scrape_mode").notNull().default("auto"), // auto | always
  scrapeSuper: boolean("scrape_super").notNull().default(false),
  usageMonth: text("usage_month").notNull().default(""),
  usageCredits: integer("usage_credits").notNull().default(0),
  autoRefresh: boolean("auto_refresh").notNull().default(false), // 0187
  refreshDays: integer("refresh_days").notNull().default(7),
  refreshDailyLimit: integer("refresh_daily_limit").notNull().default(20),
  refreshHour: integer("refresh_hour").notNull().default(5),
  // Etsy Open API v3 (0192): x-api-key = "<keystring>:<shared secret>" (eski biçim yalnız keystring). Ortaklık Awin üzerinden.
  etsyKeystringEnc: text("etsy_keystring_enc"),
  etsySecretEnc: text("etsy_secret_enc"),
  awinPublisherId: text("awin_publisher_id").notNull().default(""),
  awinEtsyMid: text("awin_etsy_mid").notNull().default(""), // Awin'deki Etsy reklamveren kimliği (pazara göre değişir)
  // eBay Browse API (0192): OAuth client credentials + eBay Partner Network kampanya no.
  ebayClientId: text("ebay_client_id").notNull().default(""),
  ebayClientSecretEnc: text("ebay_client_secret_enc"),
  ebayCampaignId: text("ebay_campaign_id").notNull().default(""),
  ebayMarketplace: text("ebay_marketplace").notNull().default("EBAY_US"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Affiliate ürünün bir WooCommerce sitesindeki yayını (harici ürün, 0184). */
export const affiliatePublications = pgTable("affiliate_publications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => affiliateProducts.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wooProductId: integer("woo_product_id"),
  imagesHash: text("images_hash"), // görseller değişmedikçe yeniden gönderilmez (Woo her gönderimde medyaya kopya indirir)
  status: text("status").notNull().default("published"), // published | error | removed
  lastError: text("last_error"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_publications_uniq").on(t.productId, t.channelId),
  byChannel: index("affiliate_publications_channel_idx").on(t.tenantId, t.channelId),
}));

/** Affiliate AI içeriği (0185): ürün × dil × tür ("page" | "youtube"). data şeması apps/web/src/lib/affiliate/content.ts. */
export const affiliateContents = pgTable("affiliate_contents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => affiliateProducts.id, { onDelete: "cascade" }),
  lang: text("lang").notNull(),
  kind: text("kind").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  model: text("model"),
  edited: boolean("edited").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_contents_uniq").on(t.productId, t.lang, t.kind),
  byTenant: index("affiliate_contents_tenant_idx").on(t.tenantId, t.productId),
}));

/** Satın alma düğmesi tıklamaları, günlük toplam (0186). IP/UA saklanmaz. product_id = sayfanın (ana) ürünü; offer_id = tıklanan
 *  teklifin ürünü (ana ürünün kendi düğmesinde product_id ile aynı), platform = amazon | etsy | ebay (0192). */
export const affiliateClicks = pgTable("affiliate_clicks", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => affiliateProducts.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  offerId: uuid("offer_id").notNull(), // FK yok: teklif silinse de geçmiş tıklama kalır
  platform: text("platform").notNull().default(""),
  day: date("day").notNull(),
  device: text("device").notNull().default("d"), // m | d
  clicks: integer("clicks").notNull().default(0),
}, (t) => ({
  pk: primaryKey({ name: "affiliate_clicks_pkey", columns: [t.productId, t.channelId, t.offerId, t.day, t.device] }),
  byDay: index("affiliate_clicks_tenant_day_idx").on(t.tenantId, t.day),
  byPlatform: index("affiliate_clicks_tenant_platform_idx").on(t.tenantId, t.platform, t.day),
}));

/** Trend Ürün Keşfi anlık görüntüsü (0189): Amazon liste sayfası × ülke × kategori. Önbellek + "listeye yeni giren" geçmişi. */
export const affiliateTrendSnapshots = pgTable("affiliate_trend_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  marketplace: text("marketplace").notNull(),
  list: text("list").notNull(),
  category: text("category").notNull().default(""),
  items: jsonb("items").$type<AffiliateTrendItem[]>().notNull().default([]),
  departments: jsonb("departments").$type<{ slug: string; name: string }[]>().notNull().default([]),
  via: text("via"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byKey: index("affiliate_trend_snapshots_key_idx").on(t.tenantId, t.marketplace, t.list, t.category, t.fetchedAt),
}));
/** Liste kartı / arama sonucu. Fiyat ve sonrası opsiyonel: eski görüntülerde yok, liste sayfalarında kısmen var. */
export interface AffiliateTrendItem {
  asin: string; rank: number; title: string | null; image: string | null;
  ratings: number | null; pctChange: number | null; section: string | null;
  price?: number | null; currency?: string | null; listPrice?: number | null; rating?: number | null; bought?: number | null;
  brand?: string | null; prime?: boolean; bestSeller?: boolean; amazonsChoice?: boolean; sponsored?: boolean;
}

/** Trend Ürün Keşfi kayıtlı araması (0195): ad + keşif ayarı/süzgeçleri (params şeması web lib/affiliate/trends.ts). */
export const affiliateTrendSearches = pgTable("affiliate_trend_searches", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byName: uniqueIndex("affiliate_trend_searches_name_uniq").on(t.tenantId, t.name),
}));

/** Çok ürünlü affiliate içeriği (0193): karşılaştırma / "en iyi X" listesi / satın alma rehberi. data şeması
 *  apps/web/src/lib/affiliate/articles.ts (ArticleContent); tek ürünlü içerikler affiliate_contents'te. */
export const affiliateArticles = pgTable("affiliate_articles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // compare | roundup | guide
  lang: text("lang").notNull(),
  title: text("title").notNull().default(""),
  productIds: uuid("product_ids").array().notNull().default(sql`'{}'::uuid[]`),
  options: jsonb("options").$type<Record<string, unknown>>().notNull().default({}),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  model: text("model"),
  edited: boolean("edited").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("affiliate_articles_tenant_idx").on(t.tenantId, t.updatedAt),
  // GIN (product_ids) — migration 0193 (affiliate_articles_products_idx).
}));

/** Çok ürünlü içeriğin bir affiliate sitesinde WordPress yazısı olarak yayını (0193). */
export const affiliateArticlePublications = pgTable("affiliate_article_publications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  articleId: uuid("article_id").notNull().references(() => affiliateArticles.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wpPostId: integer("wp_post_id"),
  link: text("link"),
  status: text("status").notNull().default("published"), // published | draft | error | removed
  lastError: text("last_error"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_article_publications_uniq").on(t.articleId, t.channelId),
  byChannel: index("affiliate_article_publications_channel_idx").on(t.tenantId, t.channelId),
}));

/** Otopilot (0197): site başına tek otomasyon. settings/plan/state şeması apps/web/src/lib/affiliate/autopilot.ts. */
export const affiliateAutopilots = pgTable("affiliate_autopilots", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  topic: text("topic").notNull(),
  marketplace: text("marketplace").notNull(),
  lang: text("lang").notNull(),
  status: text("status").notNull().default("active"), // active | paused | waiting | auto_paused
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  plan: jsonb("plan").$type<Record<string, unknown>>(),
  state: jsonb("state").$type<Record<string, unknown>>().notNull().default({}),
  pauseReason: text("pause_reason"),
  lastError: text("last_error"),
  failStreak: integer("fail_streak").notNull().default(0),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  channelUniq: uniqueIndex("affiliate_autopilots_channel_uniq").on(t.tenantId, t.channelId),
}));

export const affiliateAutopilotRuns = pgTable("affiliate_autopilot_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  autopilotId: uuid("autopilot_id").notNull().references(() => affiliateAutopilots.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull().default("scheduled"),
  status: text("status").notNull().default("running"), // running | done | stopped | error | interrupted
  stats: jsonb("stats").$type<Record<string, number>>().notNull().default({}),
  credits: integer("credits").notNull().default(0),
  aiCalls: integer("ai_calls").notNull().default(0),
  events: jsonb("events").$type<{ at: string; level: "info" | "warn" | "error"; msg: string }[]>().notNull().default([]),
  stopReason: text("stop_reason"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => ({
  byAutopilot: index("affiliate_autopilot_runs_idx").on(t.autopilotId, t.startedAt),
}));

export const affiliateAutopilotItems = pgTable("affiliate_autopilot_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  autopilotId: uuid("autopilot_id").notNull().references(() => affiliateAutopilots.id, { onDelete: "cascade" }),
  asin: text("asin").notNull(),
  title: text("title").notNull().default(""),
  image: text("image"),
  source: text("source").notNull().default(""),
  score: numeric("score", { precision: 12, scale: 2 }).notNull().default("0"),
  status: text("status").notNull().default("candidate"), // candidate | approved | imported | verified | content | published | rejected | error
  errorFrom: text("error_from"),
  productId: uuid("product_id").references(() => affiliateProducts.id, { onDelete: "set null" }),
  niche: jsonb("niche").$type<string[]>().notNull().default([]),
  preexisting: boolean("preexisting").notNull().default(false),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  rejectReason: text("reject_reason"),
  lastError: text("last_error"),
  articleCount: integer("article_count").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("affiliate_autopilot_items_uniq").on(t.autopilotId, t.asin),
  byStatus: index("affiliate_autopilot_items_status_idx").on(t.autopilotId, t.status, t.score),
}));

/** Entegrasyonlar > Google Ads (0198): Anahtar Kelime Planlayıcı. Sırlar şifreli. */
export const tenantGoogleAds = pgTable("tenant_google_ads", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  clientId: text("client_id").notNull().default(""),
  clientSecretEnc: text("client_secret_enc"),
  developerTokenEnc: text("developer_token_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  customerId: text("customer_id").notNull().default(""),
  loginCustomerId: text("login_customer_id").notNull().default(""),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Affiliate > Sosyal Medya (0198): platform uygulama bilgileri ve bağlı hesaplar. */
export const affiliateSocialApps = pgTable("affiliate_social_apps", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  clientId: text("client_id").notNull().default(""),
  clientSecretEnc: text("client_secret_enc"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.tenantId, t.platform] }) }));

export const affiliateSocialAccounts = pgTable("affiliate_social_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  externalId: text("external_id").notNull(),
  name: text("name").notNull().default(""),
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ uniq: uniqueIndex("affiliate_social_accounts_uniq").on(t.tenantId, t.platform, t.externalId) }));

export const affiliateSocialPosts = pgTable("affiliate_social_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => affiliateSocialAccounts.id, { onDelete: "cascade" }),
  sourceId: uuid("source_id").notNull(),
  externalId: text("external_id"),
  title: text("title").notNull().default(""),
  link: text("link").notNull().default(""),
  status: text("status").notNull().default("published"), // published | error
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ uniq: uniqueIndex("affiliate_social_posts_uniq").on(t.accountId, t.sourceId) }));
