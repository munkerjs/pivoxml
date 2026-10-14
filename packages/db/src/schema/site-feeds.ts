import { pgTable, uuid, text, boolean, integer, bigint, numeric, jsonb, timestamp, index, primaryKey, customType } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Sitenin WooCommerce kataloğunun aynası (feed kaynağı; pivoxml'de olmayan ürünler dahil). */
export const siteProducts = pgTable("site_products", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wooId: bigint("woo_id", { mode: "number" }).notNull(),
  parentId: bigint("parent_id", { mode: "number" }),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  visible: boolean("visible").notNull().default(true),
  purchasable: boolean("purchasable").notNull().default(true),
  sku: text("sku"), gtin: text("gtin"), mpn: text("mpn"), brand: text("brand"),
  name: text("name").notNull().default(""),
  variantSuffix: text("variant_suffix"),
  description: text("description"), shortDescription: text("short_description"),
  link: text("link"), image: text("image"), gallery: jsonb("gallery").$type<string[]>().notNull().default([]),
  regularPrice: numeric("regular_price", { precision: 14, scale: 4 }), salePrice: numeric("sale_price", { precision: 14, scale: 4 }),
  onSale: boolean("on_sale").notNull().default(false),
  taxClass: text("tax_class").notNull().default(""),
  stockStatus: text("stock_status"), stockQuantity: integer("stock_quantity"),
  categoryPaths: jsonb("category_paths").$type<string[]>().notNull().default([]), firstCategory: text("first_category"),
  deliveryDays: integer("delivery_days"), preorder: boolean("preorder").notNull().default(false), condition: text("condition"),
  modifiedAt: timestamp("modified_at", { withTimezone: true }), syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.channelId, t.wooId] }), tenantChannelIdx: index("site_products_tenant_channel_idx").on(t.tenantId, t.channelId) }));

export const siteFeeds = pgTable("site_feeds", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  fullSyncedAt: timestamp("full_synced_at", { withTimezone: true }), incrementalSyncedAt: timestamp("incremental_synced_at", { withTimezone: true }),
  syncError: text("sync_error"),
  dirtyAt: timestamp("dirty_at", { withTimezone: true }), generatedAt: timestamp("generated_at", { withTimezone: true }),
  stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("site_feeds_tenant_idx").on(t.tenantId) }));

/** Platform feed'i (Araçlar > Platform Feedleri): site aynasından kendi filtre/kural/ayarıyla üretilen XML. */
export const platformFeeds = pgTable("platform_feeds", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  platform: text("platform").notNull(),
  token: text("token").notNull().unique(),
  enabled: boolean("enabled").notNull().default(true),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  filters: jsonb("filters").$type<Record<string, unknown>>().notNull().default({}),
  rules: jsonb("rules").$type<unknown[]>().notNull().default([]),
  outputGz: bytea("output_gz"), snapshotGz: bytea("snapshot_gz"), generatedAt: timestamp("generated_at", { withTimezone: true }), error: text("error"),
  stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("platform_feeds_tenant_idx").on(t.tenantId), channelIdx: index("platform_feeds_channel_idx").on(t.channelId) }));

/** Platform feed değişiklik günlüğü (üretimler arası fark; 90 gün). */
export const platformFeedChanges = pgTable("platform_feed_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => platformFeeds.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(), wooId: bigint("woo_id", { mode: "number" }),
  title: text("title").notNull().default(""),
  kinds: text("kinds").array().notNull(),
  oldPrice: numeric("old_price", { precision: 14, scale: 2 }), newPrice: numeric("new_price", { precision: 14, scale: 2 }),
  oldQty: integer("old_qty"), newQty: integer("new_qty"), oldAvail: text("old_avail"), newAvail: text("new_avail"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ feedIdx: index("platform_feed_changes_feed_idx").on(t.feedId, t.createdAt), itemIdx: index("platform_feed_changes_item_idx").on(t.feedId, t.itemId) }));

/** Platform feed erişim günlüğü (kim/ne zaman okudu; 90 gün). */
export const platformFeedHits = pgTable("platform_feed_hits", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => platformFeeds.id, { onDelete: "cascade" }),
  bot: text("bot").notNull(), userAgent: text("user_agent").notNull().default(""), ip: text("ip"),
  status: integer("status").notNull(), bytes: integer("bytes").notNull().default(0), gzip: boolean("gzip").notNull().default(false), ms: integer("ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ feedIdx: index("platform_feed_hits_feed_idx").on(t.feedId, t.createdAt), botIdx: index("platform_feed_hits_bot_idx").on(t.feedId, t.bot, t.createdAt) }));
