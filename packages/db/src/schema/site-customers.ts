import { pgTable, uuid, text, integer, numeric, timestamp, index, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** Sitelerdeki üye hesapların özeti (0199): son aktiflik + sepet. Eklenti ≥0.75.0 `/customers/activity` → worker. */
export const siteCustomers = pgTable("site_customers", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  wpUserId: integer("wp_user_id"),
  name: text("name"),
  phone: text("phone"),
  registeredAt: timestamp("registered_at", { withTimezone: true }),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
  cartCount: integer("cart_count").notNull().default(0),
  cartTotal: numeric("cart_total", { precision: 14, scale: 2 }).notNull().default("0"),
  cartUpdatedAt: timestamp("cart_updated_at", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.tenantId, t.channelId, t.email] }),
  byEmail: index("site_customers_email_idx").on(t.tenantId, t.email),
}));
