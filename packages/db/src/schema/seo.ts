import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import type {
  SeoPlanConfig,
  SeoSelectionResult,
  SeoProductSnapshot,
  SeoContent,
  SeoTargetResult,
  SeoFilter,
} from "../seo-types";
const time = (name: string) => timestamp(name, { withTimezone: true });
export const seoPlans = pgTable(
  "seo_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"),
    config: jsonb("config").$type<SeoPlanConfig>().notNull(),
    selection: jsonb("selection").$type<SeoSelectionResult>().notNull(),
    deletedAt: time("deleted_at"),
    approvedBy: uuid("approved_by"),
    approvedAt: time("approved_at"),
    knownCostUsd: numeric("known_cost_usd", { precision: 20, scale: 10 })
      .notNull()
      .default("0"),
    reservedCostUsd: numeric("reserved_cost_usd", { precision: 20, scale: 10 })
      .notNull()
      .default("0"),
    pauseReason: text("pause_reason"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    tenant: index("seo_plans_tenant_idx").on(t.tenantId, t.createdAt),
  }),
);
export const seoItems = pgTable(
  "seo_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => seoPlans.id, { onDelete: "cascade" }),
    mscId: uuid("msc_id").notNull(),
    snapshot: jsonb("snapshot").$type<SeoProductSnapshot>().notNull(),
    stage: text("stage").notNull().default("pending"),
    analysis: text("analysis"),
    generated: jsonb("generated").$type<SeoContent>(),
    targetResults: jsonb("target_results")
      .$type<SeoTargetResult[]>()
      .notNull()
      .default([]),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    dueAt: time("due_at").notNull(),
    scheduledAt: time("scheduled_at").notNull(),
    leaseToken: uuid("lease_token"),
    leaseUntil: time("lease_until"),
    startedAt: time("started_at"),
    finishedAt: time("finished_at"),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    plan: index("seo_items_plan_idx").on(t.tenantId, t.planId),
    due: index("seo_items_due_idx").on(t.stage, t.dueAt),
    msc: index("seo_items_msc_idx").on(t.tenantId, t.mscId),
    unique: uniqueIndex("seo_items_plan_msc_uniq").on(t.planId, t.mscId),
  }),
);
export const seoCalls = pgTable(
  "seo_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => seoPlans.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => seoItems.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    stage: text("stage").notNull(),
    status: text("status").notNull().default("reserved"),
    reservedUsd: numeric("reserved_usd", {
      precision: 20,
      scale: 10,
    }).notNull(),
    actualUsd: numeric("actual_usd", { precision: 20, scale: 10 }),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => ({
    unique: uniqueIndex("seo_calls_key_uniq").on(t.planId, t.key),
    item: index("seo_calls_item_idx").on(t.tenantId, t.itemId),
  }),
);
export const seoTemplates = pgTable(
  "seo_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    value: jsonb("value").$type<SeoFilter | string>().notNull(),
    version: integer("version").notNull().default(1),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => ({ tenant: index("seo_templates_tenant_idx").on(t.tenantId) }),
);
