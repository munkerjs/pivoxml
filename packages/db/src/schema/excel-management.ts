import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  jsonb,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";
import { channels } from "./channels";
export const excelProfiles = pgTable("excel_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  supplierId: uuid("supplier_id"),
  channelId: uuid("channel_id")
    .notNull()
    .references(() => channels.id),
  settings: jsonb("settings").notNull().$type<Record<string, unknown>>(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
export const excelImports = pgTable(
  "excel_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => excelProfiles.id),
    fileName: text("file_name").notNull(),
    hash: text("hash").notNull(),
    state: text("state").notNull().default("draft"),
    fileDate: timestamp("file_date", { withTimezone: true }).notNull(),
    data: jsonb("data")
      .notNull()
      .$type<{ headers: string[]; rows: string[][] }>(),
    preview: jsonb("preview").$type<Record<string, unknown>>(),
    profileVersion: integer("profile_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
  },
  (t) => ({
    hash: uniqueIndex("excel_import_profile_hash").on(t.profileId, t.hash),
  }),
);
export const excelOffers = pgTable(
  "excel_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => excelProfiles.id),
    mscId: uuid("msc_id")
      .notNull()
      .references(() => masterStockCards.id),
    channelId: uuid("channel_id")
      .notNull()
      .references(() => channels.id),
    importId: uuid("import_id")
      .notNull()
      .references(() => excelImports.id),
    sourceKey: text("source_key").notNull(),
    state: text("state").notNull().default("active"),
    reason: text("reason"),
    sourceStock: integer("source_stock").notNull(),
    safetyStock: integer("safety_stock").notNull(),
    quota: integer("quota").notNull(),
    consumed: integer("consumed").notNull().default(0),
    baselineConsumed: integer("baseline_consumed").notNull().default(0),
    cost: numeric("cost", { precision: 18, scale: 6 }).notNull(),
    vat: numeric("vat", { precision: 6, scale: 3 }).notNull(),
    currency: text("currency").notNull(),
    minimum: integer("minimum").notNull().default(1),
    snapshotAt: timestamp("snapshot_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    pricing: jsonb("pricing").notNull().$type<Record<string, unknown>>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    match: uniqueIndex("excel_offer_profile_product").on(t.profileId, t.mscId),
  }),
);
export const excelMatches = pgTable(
  "excel_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => excelProfiles.id),
    sourceKey: text("source_key").notNull(),
    mscId: uuid("msc_id")
      .notNull()
      .references(() => masterStockCards.id),
  },
  (t) => ({
    key: uniqueIndex("excel_match_profile_key").on(t.profileId, t.sourceKey),
  }),
);
export const excelOrderLedger = pgTable(
  "excel_order_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => excelOffers.id),
    quantity: integer("quantity").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    key: uniqueIndex("excel_ledger_order_offer").on(t.orderId, t.offerId),
  }),
);
