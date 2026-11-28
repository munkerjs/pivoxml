import { sql } from "drizzle-orm";
import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, timestamp, index, uniqueIndex, jsonb, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

export const selectorType = pgEnum("selector_type", ["css", "xpath"]);
export const uaPreset = pgEnum("ua_preset", ["chrome", "googlebot", "bingbot", "custom"]);
export const targetHealth = pgEnum("target_health", ["ok", "failing"]);

export const scrapeTargets = pgTable("scrape_targets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull().default(""),
  active: boolean("active").notNull().default(true),
  uaPreset: uaPreset("ua_preset").notNull().default("chrome"),
  uaCustom: text("ua_custom"),
  nameSel: text("name_sel"), nameType: selectorType("name_type").notNull().default("css"),
  brandSel: text("brand_sel"), brandType: selectorType("brand_type").notNull().default("css"),
  breadcrumbSel: text("breadcrumb_sel"), breadcrumbType: selectorType("breadcrumb_type").notNull().default("css"),
  priceSel: text("price_sel"), priceType: selectorType("price_type").notNull().default("css"),
  salePriceSel: text("sale_price_sel"), salePriceType: selectorType("sale_price_type").notNull().default("css"),
  skuSel: text("sku_sel"), skuType: selectorType("sku_type").notNull().default("css"),
  stockSel: text("stock_sel"), stockType: selectorType("stock_type").notNull().default("css"),
  /** Ürün görseli seçicisi (0174): src/data-src/srcset/content okunur; boşsa JSON-LD / microdata / og:image. */
  imageSel: text("image_sel"), imageType: selectorType("image_type").notNull().default("css"),
  // Bu sitedeki fiyatlar KDV DAHİL mi yayınlanıyor? (Hariç ise repricing öncesi KDV eklenmeden karşılaştırılır.)
  pricesVatIncluded: boolean("prices_vat_included").notNull().default(true),
  cron: text("cron").notNull().default("manual"),
  scheduleActive: boolean("schedule_active").notNull().default(false),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  health: targetHealth("health").notNull().default("ok"),
  // Ürün keşfi (0172): sitemap adresi (boş = robots.txt / standart yollardan bulunur), son keşif özeti (robots/llms/sitemap),
  // sitemap lastmod izleme (zamanı değişen takipli ürün hemen yeniden çekilir).
  sitemapUrl: text("sitemap_url"),
  discovery: jsonb("discovery").$type<Record<string, unknown>>().notNull().default({}),
  sitemapWatch: boolean("sitemap_watch").notNull().default(false),
  /** 0200: 'site' (seçicili rakip site) | 'akakce' (fiyat karşılaştırma: bir sayfada çok satıcı). */
  kind: text("kind").$type<"site" | "akakce">().notNull().default("site"),
  /** Platformdaki bizim mağaza adlarımız (virgülle); boşsa sitelerimizin alan adlarından tanınır. */
  ourSellers: text("our_sellers"),
  lastWatchAt: timestamp("last_watch_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("scrape_targets_tenant_idx").on(t.tenantId) }));

export const competitorLinks = pgTable("competitor_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  // Null = bize ait olmayan ürün (sadece rakip fiyat takibi). Bu durumda title kullanılır.
  mscId: uuid("msc_id").references(() => masterStockCards.id, { onDelete: "cascade" }),
  title: text("title"), // MSC yoksa gösterilecek takip adı
  targetId: uuid("target_id").notNull().references(() => scrapeTargets.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  /** 0203: bu rakibin kıyaslandığı mağaza siteleri (channels.id, purpose=store). Boş = tüm siteler. */
  channelIds: uuid("channel_ids").array().notNull().default(sql`'{}'::uuid[]`),
  lastPrice: numeric("last_price", { precision: 14, scale: 4 }),
  lastSalePrice: numeric("last_sale_price", { precision: 14, scale: 4 }),
  lastStock: text("last_stock"),
  lastScrapedAt: timestamp("last_scraped_at", { withTimezone: true }),
  lastError: text("last_error"),
  /** Rakip sitemap'indeki son güncelleme zamanı (lastmod) — değişince fiyat hemen yeniden çekilir. */
  sitemapLastmod: text("sitemap_lastmod"),
  /** Rakip ürün adı (sayfadan okunan / öneriden) ve paket adedi ("50 Li") — birim fiyat kıyası için (0173). */
  compName: text("comp_name"),
  compPack: integer("comp_pack"),
  /** 0200 platform linki (Akakçe): son okumadaki satıcılar, sıramız, satıcı sayısı, platformdaki fiyatımız, birinci rakip.
   *  lastPrice = bizim DIŞIMIZDAKİ en ucuz satıcı (otomatik fiyat motoru platformu sıradan rakip gibi görür). */
  offers: jsonb("offers").$type<{ seller: string; price: number; ship: number | null; stock: number | null; badge: string | null; us: boolean }[]>(),
  ourRank: integer("our_rank"),
  sellerCount: integer("seller_count"),
  ourPlatformPrice: numeric("our_platform_price", { precision: 14, scale: 4 }),
  leaderName: text("leader_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("competitor_links_msc_idx").on(t.mscId),
  targetIdx: index("competitor_links_target_idx").on(t.targetId),
  uniq: uniqueIndex("competitor_links_msc_url_uniq").on(t.mscId, t.url),
}));

export const competitorObservations = pgTable("competitor_observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").notNull().references(() => competitorLinks.id, { onDelete: "cascade" }),
  price: numeric("price", { precision: 14, scale: 4 }),
  salePrice: numeric("sale_price", { precision: 14, scale: 4 }),
  stock: text("stock"), brand: text("brand"), category: text("category"), sku: text("sku"),
  scrapedAt: timestamp("scraped_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ linkIdx: index("competitor_observations_link_idx").on(t.linkId, t.scrapedAt) }));

export const scrapeEventKind = pgEnum("scrape_event_kind", ["fetch_error", "selector_miss", "price_change", "repriced", "run_summary", "position_lost", "position_won"]);

export const scrapeEvents = pgTable("scrape_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => scrapeTargets.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").references(() => competitorLinks.id, { onDelete: "set null" }),
  mscId: uuid("msc_id").references(() => masterStockCards.id, { onDelete: "set null" }),
  kind: scrapeEventKind("kind").notNull(),
  message: text("message").notNull().default(""),
  oldValue: numeric("old_value", { precision: 14, scale: 4 }),
  newValue: numeric("new_value", { precision: 14, scale: 4 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("scrape_events_tenant_idx").on(t.tenantId, t.createdAt),
  targetIdx: index("scrape_events_target_idx").on(t.targetId, t.createdAt),
}));

export const repriceEffect = pgEnum("reprice_effect", ["percent_below", "fixed_below", "percent_above", "fixed_above", "close_on_removal"]);
export const repriceScope = pgEnum("reprice_scope", ["all", "brand", "category", "product"]);

export const repricingRules = pgTable("repricing_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  scope: repriceScope("scope").notNull().default("all"),
  scopeValue: text("scope_value"),
  effectType: repriceEffect("effect_type").notNull().default("percent_below"),
  effectValue: numeric("effect_value", { precision: 10, scale: 2 }).notNull().default("0"),
  minMarginPct: numeric("min_margin_pct", { precision: 6, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("repricing_rules_tenant_idx").on(t.tenantId) }));

/** Rakip ürün keşfi önerisi: bizim yayındaki kart ↔ rakip ürün URL'si (sitemap'ten bulunur, sayfa JSON-LD'siyle doğrulanır). */
export const competitorSuggestions = pgTable("competitor_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => scrapeTargets.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  urlTitle: text("url_title"),
  method: text("method").notNull(),
  score: numeric("score", { precision: 5, scale: 3 }).notNull().default("0"),
  verdict: text("verdict").notNull(),
  reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
  verified: boolean("verified").notNull().default(false),
  pageName: text("page_name"), pageGtin: text("page_gtin"), pageBrand: text("page_brand"),
  pagePrice: numeric("page_price", { precision: 14, scale: 4 }), pageCurrency: text("page_currency"),
  pageInStock: boolean("page_in_stock"), pageImage: text("page_image"),
  /** Rakibin llms.txt'inde (AI'a öne çıkardığı sayfalar) geçiyor. */
  aiPriority: boolean("ai_priority").notNull().default(false),
  lastmod: text("lastmod"),
  /** Sayfa doğrulaması denendi (0175; worker sırayla); lastmod değişirse sıfırlanır → yeniden doğrulanır. */
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  checkError: text("check_error"),
  /** suggested | accepted | rejected | auto_rejected (sayfa bambaşka ürün) */
  status: text("status").notNull().default("suggested"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("competitor_suggestions_uniq").on(t.targetId, t.mscId, t.url),
  tenantIdx: index("competitor_suggestions_tenant_idx").on(t.tenantId, t.status),
}));

/** 0200: kart × kapsam ('sites' = tüm rakip siteler, ya da platform link id'si) birincilik durumu — "rakip öne geçti" geçişi buradan. */
export const competitorPositions = pgTable("competitor_positions", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  scope: text("scope").notNull(),
  isFirst: boolean("is_first").notNull(),
  rank: integer("rank"),
  leaderName: text("leader_name"),
  leaderPrice: numeric("leader_price", { precision: 14, scale: 4 }),
  ourPrice: numeric("our_price", { precision: 14, scale: 4 }),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.tenantId, t.mscId, t.scope] }) }));
