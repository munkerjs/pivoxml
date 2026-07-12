import { pgTable, uuid, text, boolean, integer, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

export interface AutomationCondition { field: string; op: string; value: string }
export interface AutomationAction {
  type: "notify" | "forward_to_shop";
  level?: "info" | "success" | "warning" | "error"; // notify
  title?: string; body?: string;                     // notify (şablon: {no} {total} {profit} {source} {customer})
}

/** Sipariş otomasyonu: koşullar sağlanınca aksiyonlar çalışır (yeni sipariş havuza düşünce değerlendirilir). */
export const orderAutomations = pgTable("order_automations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  logic: text("logic").notNull().default("and"), // 'and' | 'or'
  conditions: jsonb("conditions").$type<AutomationCondition[]>().notNull().default([]),
  actions: jsonb("actions").$type<AutomationAction[]>().notNull().default([]),
  fireCount: integer("fire_count").notNull().default(0),
  lastFiredAt: timestamp("last_fired_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("order_automations_tenant_idx").on(t.tenantId, t.enabled),
}));
