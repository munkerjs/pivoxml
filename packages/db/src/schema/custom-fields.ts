import { pgTable, uuid, text, jsonb, integer, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Kiracı bazlı ACF alan tanımı. channelIds: hedef WooCommerce kanal id'leri (yalnız bu sitelere yazılır). */
export const customFields = pgTable("custom_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  acfKey: text("acf_key").notNull(),
  fieldKey: text("field_key"),
  template: text("template"),
  channelIds: jsonb("channel_ids").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("custom_fields_tenant_idx").on(t.tenantId),
}));
