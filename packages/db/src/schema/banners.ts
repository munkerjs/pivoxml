import { pgTable, uuid, text, integer, jsonb, timestamp, numeric, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** Banner şablonu: site bazlı tasarım dili (referans banner'lar + stil rehberi + renk/tipografi/yerleşim/sahne) + ölçü. */
export const bannerTemplates = pgTable("banner_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").references(() => channels.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  width: integer("width").notNull().default(1920),
  height: integer("height").notNull().default(1080),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("banner_templates_tenant_idx").on(t.tenantId, t.updatedAt) }));

/** Şablondan üretilen banner (galeri). Dosya /uploads/studio/<tenant>/ altında. */
export const banners = pgTable("banners", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  templateId: uuid("template_id").notNull().references(() => bannerTemplates.id, { onDelete: "cascade" }),
  mscIds: jsonb("msc_ids").$type<string[]>().notNull().default([]),
  copy: jsonb("copy").$type<Record<string, unknown>>().notNull().default({}),
  direction: text("direction"),
  prompt: text("prompt"),
  url: text("url").notNull(),
  width: integer("width"), height: integer("height"),
  model: text("model"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 4 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tplIdx: index("banners_template_idx").on(t.tenantId, t.templateId, t.createdAt) }));
