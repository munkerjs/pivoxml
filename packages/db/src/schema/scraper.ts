import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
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
  // Bu sitedeki fiyatlar KDV DAHİL mi yayınlanıyor? (Hariç ise repricing öncesi KDV eklenmeden karşılaştırılır.)
  pricesVatIncluded: boolean("prices_vat_included").notNull().default(true),
  cron: text("cron").notNull().default("manual"),
  scheduleActive: boolean("schedule_active").notNull().default(false),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  health: targetHealth("health").notNull().default("ok"),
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
  lastPrice: numeric("last_price", { precision: 14, scale: 4 }),
  lastSalePrice: numeric("last_sale_price", { precision: 14, scale: 4 }),
  lastStock: text("last_stock"),
  lastScrapedAt: timestamp("last_scraped_at", { withTimezone: true }),
  lastError: text("last_error"),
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

export const scrapeEventKind = pgEnum("scrape_event_kind", ["fetch_error", "selector_miss", "price_change", "repriced", "run_summary"]);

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
