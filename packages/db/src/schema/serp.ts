import { pgTable, uuid, text, integer, timestamp, jsonb, primaryKey, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** 0214: serper.dev (Google arama sonuçları, resmi ücretli API) — hesap başına anahtar (şifreli) + aylık sayaç. */
export const tenantSerpSettings = pgTable("tenant_serp_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  apiKeyEnc: text("api_key_enc"),
  gl: text("gl").notNull().default("tr"),
  hl: text("hl").notNull().default("tr"),
  monthlyLimit: integer("monthly_limit").notNull().default(2000),
  usageMonth: text("usage_month").notNull().default(""),
  usageCount: integer("usage_count").notNull().default(0),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sorgu × ülke × dil başına son sonuç (14 gün önbellek). */
export const serpResults = pgTable("serp_results", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  queryKey: text("query_key").notNull(),
  gl: text("gl").notNull(),
  hl: text("hl").notNull(),
  query: text("query").notNull(),
  data: jsonb("data").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.queryKey, t.gl, t.hl] }), index("serp_results_fetched_idx").on(t.tenantId, t.fetchedAt)]);

/** 0218: Google PageSpeed Insights API anahtarı (hesap başına, şifreli) — Site Sağlığı hız denetimi. */
export const tenantPagespeed = pgTable("tenant_pagespeed", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  apiKeyEnc: text("api_key_enc"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
