import { pgTable, uuid, text, boolean, integer, jsonb, timestamp, index, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

/** Geçici toplu değişiklik kaydı (Yayınlanan Ürünler > Geçici Değişiklikler). */
export const mscTempChanges = pgTable("msc_temp_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  scope: jsonb("scope").$type<Record<string, unknown>>().notNull().default({}),
  updates: jsonb("updates").$type<{ field: string; value: string }[]>().notNull().default([]),
  status: text("status").notNull().default("active"),
  productCount: integer("product_count").notNull().default(0),
  createdBy: uuid("created_by"), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revertedBy: uuid("reverted_by"), revertedAt: timestamp("reverted_at", { withTimezone: true }),
  revertStats: jsonb("revert_stats").$type<Record<string, number>>(),
}, (t) => ({ tenantIdx: index("msc_temp_changes_tenant_idx").on(t.tenantId, t.createdAt) }));

/** Ürün × alan bazında eski/yeni değer (geri alma için). */
export const mscTempChangeItems = pgTable("msc_temp_change_items", {
  changeId: uuid("change_id").notNull().references(() => mscTempChanges.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  field: text("field").notNull(),
  oldValue: text("old_value"), newValue: text("new_value"),
  wasLocked: boolean("was_locked").notNull().default(false),
  revertedAt: timestamp("reverted_at", { withTimezone: true }), revertNote: text("revert_note"),
}, (t) => ({ pk: primaryKey({ columns: [t.changeId, t.mscId, t.field] }), tenantIdx: index("msc_temp_change_items_tenant_idx").on(t.tenantId) }));
