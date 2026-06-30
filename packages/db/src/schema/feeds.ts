import { pgTable, pgEnum, uuid, text, boolean, integer, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { suppliers } from "./app";

export const feedMatchMethod = pgEnum("feed_match_method", ["sku_sku", "barcode_barcode", "xmlid_sku", "xmlid_barcode"]);
export const feedCurrency = pgEnum("feed_currency", ["TRY", "USD", "EUR", "GBP"]);
export const feedFxSource = pgEnum("feed_fx_source", ["tcmb", "manual"]);

export const supplierFeeds = pgTable("supplier_feeds", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  xmlUrl: text("xml_url").notNull().default(""),
  status: boolean("status").notNull().default(true),
  productBatchSize: integer("product_batch_size").notNull().default(500),
  matchMethod: feedMatchMethod("match_method").notNull().default("sku_sku"),
  productNodePath: text("product_node_path"),
  authUsername: text("auth_username"),
  authPasswordEnc: text("auth_password_enc"),
  authHeaders: jsonb("auth_headers").$type<Record<string, string>>().notNull().default({}),
  encoding: text("encoding").notNull().default("UTF-8"),
  userAgent: text("user_agent"),
  proxyIp: text("proxy_ip"),
  fallbackCurrency: feedCurrency("fallback_currency").notNull().default("TRY"),
  fxSource: feedFxSource("fx_source").notNull().default("tcmb"),
  scheduleStatus: boolean("schedule_status").notNull().default(false),
  cronExpr: text("cron_expr"),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("supplier_feeds_tenant_idx").on(t.tenantId),
  supplierIdx: index("supplier_feeds_supplier_idx").on(t.supplierId),
}));
