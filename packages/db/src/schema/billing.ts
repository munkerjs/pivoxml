import { pgTable, uuid, text, boolean, integer, numeric, jsonb, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { ModuleKey, PackageLimits } from "../catalog";

export const packages = pgTable("packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  priceMonthlyUsd: numeric("price_monthly_usd", { precision: 10, scale: 2 }).notNull().default("0"),
  priceYearlyUsd: numeric("price_yearly_usd", { precision: 10, scale: 2 }).notNull().default("0"),
  modules: jsonb("modules").$type<ModuleKey[]>().notNull().default([]),
  limits: jsonb("limits").$type<PackageLimits>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  slugIdx: uniqueIndex("packages_slug_idx").on(t.slug),
}));
