import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

export const channelType = pgEnum("channel_type", ["woocommerce"]);
export const channelAuthMethod = pgEnum("channel_auth_method", ["rest_api", "app_password"]);

/** Satış sitesi (kanal). Şimdilik WooCommerce; 2 kimlik yöntemi: REST API anahtarı veya Application Password. */
export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: channelType("type").notNull().default("woocommerce"),
  storeUrl: text("store_url").notNull().default(""),
  authMethod: channelAuthMethod("auth_method").notNull().default("app_password"),
  // REST API yöntemi
  consumerKey: text("consumer_key"),
  consumerSecretEnc: text("consumer_secret_enc"),
  // Application Password yöntemi
  username: text("username"),
  appPasswordEnc: text("app_password_enc"),
  status: boolean("status").notNull().default(true),
  lastConnectedAt: timestamp("last_connected_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("channels_tenant_idx").on(t.tenantId),
}));

export const publicationStatus = pgEnum("publication_status", ["draft", "published"]);

/** Bir MSC'nin bir siteye (kanal) yayınlanma ayarları + sonucu. Ürün başına birden çok site. */
export const mscPublications = pgTable("msc_publications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wooProductId: integer("woo_product_id"),
  taxClass: text("tax_class"),            // "", "reduced-rate", "zero-rate"
  brandId: integer("brand_id"),
  brandName: text("brand_name"),
  categoryId: integer("category_id"),
  categoryName: text("category_name"),
  manualStock: integer("manual_stock").notNull().default(0),
  featured: boolean("featured").notNull().default(false),
  saleEnabled: boolean("sale_enabled").notNull().default(false),
  salePercent: numeric("sale_percent", { precision: 6, scale: 2 }),
  saleFrom: timestamp("sale_from", { withTimezone: true }),
  saleTo: timestamp("sale_to", { withTimezone: true }),
  status: publicationStatus("status").notNull().default("draft"),
  mediaIds: jsonb("media_ids").$type<number[]>().notNull().default([]),
  lastPublishedAt: timestamp("last_published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("msc_publications_msc_idx").on(t.mscId),
  uniq: uniqueIndex("msc_publications_msc_channel_uniq").on(t.mscId, t.channelId),
}));
