import { pgTable, uuid, text, boolean, numeric, jsonb, timestamp, integer, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** Bir sitenin (kanal) AI motorlarındaki görünürlüğünü izleyen hedef. */
export const aiVisibilityTargets = pgTable("ai_visibility_targets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  domain: text("domain").notNull().default(""),
  brandAliases: jsonb("brand_aliases").$type<string[]>().notNull().default([]),
  enabled: boolean("enabled").notNull().default(true),
  weekly: boolean("weekly").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ chanUq: uniqueIndex("ai_vis_target_channel_uq").on(t.tenantId, t.channelId) }));

/** Ölçülecek sorular (marka içermez). */
export const aiVisibilityPrompts = pgTable("ai_visibility_prompts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => aiVisibilityTargets.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ targetIdx: index("ai_vis_prompt_target_idx").on(t.targetId) }));

/** Bir ölçüm çalıştırması (haftalık ya da manuel) + toplu oranlar. */
export const aiVisibilityRuns = pgTable("ai_visibility_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => aiVisibilityTargets.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull().default("manual"), // 'manual' | 'scheduled'
  status: text("status").notNull().default("running"),  // 'running' | 'success' | 'error'
  promptCount: integer("prompt_count").notNull().default(0),
  presenceRate: numeric("presence_rate", { precision: 5, scale: 2 }),
  citationRate: numeric("citation_rate", { precision: 5, scale: 2 }),
  perEngine: jsonb("per_engine").$type<Record<string, { presence: number; citation: number }>>().notNull().default({}),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => ({ targetIdx: index("ai_vis_run_target_idx").on(t.targetId, t.startedAt) }));

/** Bir çalıştırmada her (prompt × motor) sonucu. */
export const aiVisibilityResults = pgTable("ai_visibility_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => aiVisibilityRuns.id, { onDelete: "cascade" }),
  promptId: uuid("prompt_id").references(() => aiVisibilityPrompts.id, { onDelete: "set null" }),
  engine: text("engine").notNull(), // 'perplexity' | 'gemini'
  mentioned: boolean("mentioned").notNull().default(false),
  cited: boolean("cited").notNull().default(false),
  citations: jsonb("citations").$type<string[]>().notNull().default([]),
  excerpt: text("excerpt").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ runIdx: index("ai_vis_result_run_idx").on(t.runId) }));
