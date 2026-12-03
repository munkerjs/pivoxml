import { pgTable, uuid, text, integer, real, date, timestamp, index, primaryKey, bigint, jsonb, boolean, numeric } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** SEO > Search Console (0205): hesap başına Google bağlantısı (sırlar şifreli). İstemci boşsa Google Ads istemcisi kullanılır. */
export const tenantSearchConsole = pgTable("tenant_search_console", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  clientId: text("client_id").notNull().default(""),
  clientSecretEnc: text("client_secret_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Site ↔ Search Console mülkü (kanal başına bir mülk) + eşitleme durumu. */
export const gscSites = pgTable("gsc_sites", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  property: text("property").notNull(),
  country: text("country").notNull().default("tur"),
  syncedThrough: date("synced_through"),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastError: text("last_error"),
  errorAt: timestamp("error_at", { withTimezone: true }),
  rowsLast: integer("rows_last").notNull().default(0),
  pagesSyncedAt: timestamp("pages_synced_at", { withTimezone: true }),
  pagesCount: integer("pages_count").notNull().default(0),
  /** 0208 Dizin Durumu: günlük URL denetimi kotası (Google mülk başına 2000/gün) + bugünkü sayaç (İstanbul günü). */
  inspectDailyCap: integer("inspect_daily_cap").notNull().default(1000),
  inspectDay: date("inspect_day"),
  inspectCount: integer("inspect_count").notNull().default(0),
  inspectRunningSince: timestamp("inspect_running_since", { withTimezone: true }),
  inspectError: text("inspect_error"),
  inspectErrorAt: timestamp("inspect_error_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("gsc_sites_tenant_idx").on(t.tenantId) }));

/** Ham Search Console verisi: sayfa × sorgu × gün (kesin veri). Sıralama takibi bunu okur. */
export const gscPageQueryDaily = pgTable("gsc_page_query_daily", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  page: text("page").notNull(),
  query: text("query").notNull(),
  clicks: integer("clicks").notNull().default(0),
  impressions: integer("impressions").notNull().default(0),
  position: real("position").notNull().default(0),
}, (t) => ({
  pk: primaryKey({ columns: [t.channelId, t.day, t.page, t.query] }),
  channelPageIdx: index("gsc_pqd_channel_page_idx").on(t.channelId, t.page, t.day),
  tenantIdx: index("gsc_pqd_tenant_idx").on(t.tenantId),
}));

/** Sıralama Takibi (0206): sitedeki yayındaki ürün adresleri (Woo REST, günde bir). path = host'suz, çözülmüş, küçük harf, sondaki / yok. */
export const gscProductPages = pgTable("gsc_product_pages", {
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  wooId: bigint("woo_id", { mode: "number" }).notNull(),
  path: text("path").notNull(),
  name: text("name").notNull().default(""),
  sku: text("sku"),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  /** 0207: son 28 gün özeti (eşitleme sonrası). q = arama, i = gösterim, c = tıklama, p = ortalama sıra. */
  topQueries: jsonb("top_queries").$type<{ q: string; i: number; c: number; p: number }[]>().notNull().default([]),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  position: real("position"),
  statsTo: date("stats_to"),
  /** 0208 Dizin Durumu: Woo permalink (gerçek adres) + son URL denetimi (Google, en-US metinleri). */
  url: text("url"),
  idxVerdict: text("idx_verdict"),
  idxCoverage: text("idx_coverage"),
  idxState: text("idx_state"),
  idxFetch: text("idx_fetch"),
  idxRobots: text("idx_robots"),
  idxLastCrawl: timestamp("idx_last_crawl", { withTimezone: true }),
  idxGoogleCanonical: text("idx_google_canonical"),
  idxUserCanonical: text("idx_user_canonical"),
  idxInSitemap: boolean("idx_in_sitemap"),
  idxError: text("idx_error"),
  idxInspectedAt: timestamp("idx_inspected_at", { withTimezone: true }),
}, (t) => ({ pk: primaryKey({ columns: [t.channelId, t.wooId] }), tenantIdx: index("gsc_product_pages_tenant_idx").on(t.tenantId) }));

/** SEO > Site Sağlığı (0216): site başına son denetim sonucu. */
export const seoSiteHealth = pgTable("seo_site_health", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  result: jsonb("result"),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("seo_site_health_tenant_idx").on(t.tenantId)]);

/** SEO Otopilot (0217): site başına günlük otomatik Toplu SEO planı (varsayılan kapalı). */
export const seoAutopilots = pgTable("seo_autopilots", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  dailyLimit: integer("daily_limit").notNull().default(300),
  monthlyBudgetUsd: numeric("monthly_budget_usd", { precision: 10, scale: 2 }).notNull().default("20"),
  enabledBy: uuid("enabled_by"),
  trialPlanId: uuid("trial_plan_id"),
  trialApproved: boolean("trial_approved").notNull().default(false),
  lastPlanId: uuid("last_plan_id"),
  lastRunDay: date("last_run_day"),
  lastNote: text("last_note"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("seo_autopilots_tenant_idx").on(t.tenantId)]);

/** Blog Otopilotu (0219): site başına haftada N yazı (varsayılan KAPALI, TASLAK). */
export const blogAutopilots = pgTable("blog_autopilots", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  postsPerWeek: integer("posts_per_week").notNull().default(2),
  targetStatus: text("target_status").notNull().default("draft"),
  lengthKey: text("length_key").notNull().default("normal"),
  categoryIds: jsonb("category_ids").$type<number[]>().notNull().default([]),
  enabledBy: uuid("enabled_by"),
  lastRunDay: date("last_run_day"),
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastNote: text("last_note"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("blog_autopilots_tenant_idx").on(t.tenantId)]);

/** Otopilotun yazdığı yazılar: ürün tekrar seçilmesin + panelde ilerleme. msc_id FK'si migration'da (SET NULL). */
export const blogAutopilotPosts = pgTable("blog_autopilot_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id"),
  wooId: bigint("woo_id", { mode: "number" }),
  wpPostId: integer("wp_post_id"),
  title: text("title").notNull(),
  focusKeyword: text("focus_keyword"),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("blog_autopilot_posts_channel_idx").on(t.channelId, t.createdAt), index("blog_autopilot_posts_tenant_idx").on(t.tenantId)]);
