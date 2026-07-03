import { pgTable, uuid, text, boolean, numeric, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Kargo firması — desi aralıklarına göre tarifelenir + isteğe bağlı ekstra ücretler. */
export const shippingCarriers = pgTable("shipping_carriers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("shipping_carriers_tenant_idx").on(t.tenantId) }));

/** Desi aralığı → tutar (min ≤ desi ≤ max). */
export const shippingTiers = pgTable("shipping_tiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  carrierId: uuid("carrier_id").notNull().references(() => shippingCarriers.id, { onDelete: "cascade" }),
  minDesi: numeric("min_desi", { precision: 10, scale: 2 }).notNull().default("0"),
  maxDesi: numeric("max_desi", { precision: 10, scale: 2 }).notNull().default("0"),
  price: numeric("price", { precision: 12, scale: 2 }).notNull().default("0"),
}, (t) => ({ carrierIdx: index("shipping_tiers_carrier_idx").on(t.carrierId) }));

/** Firmaya ait sabit ekstra ücretler (ör. yakıt/hizmet bedeli). */
export const shippingExtras = pgTable("shipping_extras", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  carrierId: uuid("carrier_id").notNull().references(() => shippingCarriers.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull().default("0"),
}, (t) => ({ carrierIdx: index("shipping_extras_carrier_idx").on(t.carrierId) }));
