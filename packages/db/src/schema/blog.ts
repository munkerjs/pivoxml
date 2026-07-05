import { pgTable, uuid, text, boolean, integer, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

// Zamanlanmış blog içerik planları: belirli aralıklarla (cron) verilen konudan içerik üretir.
export const blogPlans = pgTable("blog_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  topic: text("topic").notNull().default(""),
  cron: text("cron").notNull().default("manual"),
  scheduleActive: boolean("schedule_active").notNull().default(false),
  targetStatus: text("target_status").notNull().default("draft"), // draft | publish
  productName: text("product_name"),
  productUrl: text("product_url"),
  categoryIds: jsonb("category_ids").$type<number[]>().notNull().default([]),
  tagIds: jsonb("tag_ids").$type<number[]>().notNull().default([]),
  // Sihirbaz üretim ayarları (tür, dil, ton, uzunluk, zenginleştirme, link, indexnow vb.).
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("blog_plans_tenant_idx").on(t.tenantId),
  channelIdx: index("blog_plans_channel_idx").on(t.channelId),
}));

// Üretilen blog yazılarının kaydı — aynı başlığın/konunun tekrar üretilmesini önlemek için (dedup).
export const blogGeneratedPosts = pgTable("blog_generated_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  planId: uuid("plan_id").references(() => blogPlans.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  titleNorm: text("title_norm").notNull(), // normalize edilmiş başlık (küçük harf, tek boşluk, noktalama yok)
  topic: text("topic").notNull().default(""),
  wpPostId: integer("wp_post_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("blog_generated_posts_tenant_idx").on(t.tenantId),
  normIdx: index("blog_generated_posts_norm_idx").on(t.channelId, t.titleNorm),
}));
