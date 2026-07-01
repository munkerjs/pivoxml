import { pgTable, pgEnum, uuid, text, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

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
