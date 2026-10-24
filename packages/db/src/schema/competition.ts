import { pgTable, uuid, text, integer, jsonb, timestamp, numeric, boolean, index, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { feedProducts } from "./feeds";

/** Rekabet Analizi: feed ürünü başına normalize eşleştirme terimleri (worker üretir). */
export const competitionTerms = pgTable("competition_terms", {
  feedProductId: uuid("feed_product_id").primaryKey().references(() => feedProducts.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull(),
  supplierKey: uuid("supplier_key").notNull(),
  brandNorm: text("brand_norm").notNull().default(""),
  gtinNorm: text("gtin_norm").notNull().default(""),
  normName: text("norm_name").notNull().default(""),
  codes: text("codes").array().notNull().default([]),
  nums: jsonb("nums").$type<Record<string, string>>().notNull().default({}),
  colors: text("colors").array().notNull().default([]),
  netCost: numeric("net_cost", { precision: 14, scale: 2 }),
  stock: integer("stock"),
  srcHash: text("src_hash"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("competition_terms_tenant_idx").on(t.tenantId) }));

/** İki farklı tedarikçi ürünü arasındaki eşleşme kararı (a_id < b_id). */
export const competitionLinks = pgTable("competition_links", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  aId: uuid("a_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  bId: uuid("b_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  method: text("method").notNull(),
  score: numeric("score", { precision: 5, scale: 3 }).notNull().default("0"),
  verdict: text("verdict").notNull(),
  status: text("status").notNull().default("auto"),
  reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
  aiReason: text("ai_reason"),
  /** Kullanıcı kararı zamanı (onay/red/gruptan çıkar/manuel; 0175) — worker'ın updated_at'ı yenilemesinden bağımsız (Günlük Görevler). */
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.aId, t.bId] }), tenantIdx: index("competition_links_tenant_idx").on(t.tenantId, t.status, t.verdict) }));

export const competitionGroups = pgTable("competition_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  brand: text("brand"), category: text("category"), image: text("image"),
  supplierCount: integer("supplier_count").notNull(),
  memberCount: integer("member_count").notNull(),
  minCost: numeric("min_cost", { precision: 16, scale: 4 }), minCostAny: numeric("min_cost_any", { precision: 16, scale: 4 }),
  avgCost: numeric("avg_cost", { precision: 16, scale: 4 }), maxCost: numeric("max_cost", { precision: 16, scale: 4 }),
  spreadPct: numeric("spread_pct", { precision: 9, scale: 2 }),
  bestFeedProductId: uuid("best_feed_product_id"), bestSupplier: text("best_supplier"),
  confidence: text("confidence").notNull(),
  mixed: boolean("mixed").notNull().default(false),
  mscId: uuid("msc_id"), currentCost: numeric("current_cost", { precision: 16, scale: 4 }), currentSupplier: text("current_supplier"), saving: numeric("saving", { precision: 16, scale: 4 }),
  hasManual: boolean("has_manual").notNull().default(false),
  currentStock: integer("current_stock"),
  backupFeedProductId: uuid("backup_feed_product_id"), backupSupplier: text("backup_supplier"),
  backupCost: numeric("backup_cost", { precision: 16, scale: 4 }), backupStock: integer("backup_stock"),
  sold30d: integer("sold_30d"), impact30d: numeric("impact_30d", { precision: 14, scale: 2 }),
  // Min. satış adedi (koli şartı): kartın kaynağınınki + yalnız koli alımında daha ucuz olan teklif.
  currentMinQty: integer("current_min_qty"),
  boxCost: numeric("box_cost", { precision: 16, scale: 4 }), boxMinQty: integer("box_min_qty"), boxSupplier: text("box_supplier"),
  // Fiyat alanları ADET fiyatıdır (0171); paket adedi: en uygun teklifin ve kartın kaynağının.
  bestPack: integer("best_pack"), currentPack: integer("current_pack"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("competition_groups_tenant_idx").on(t.tenantId, t.spreadPct) }));

export const competitionGroupMembers = pgTable("competition_group_members", {
  groupId: uuid("group_id").notNull().references(() => competitionGroups.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedProductId: uuid("feed_product_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  supplierKey: uuid("supplier_key").notNull(),
  netCost: numeric("net_cost", { precision: 14, scale: 2 }),
  stock: integer("stock"),
  minQty: integer("min_qty"),
  /** Paket adedi (addaki "50 Li"); net_cost paket fiyatıdır, birim = net_cost / pack. */
  pack: integer("pack"),
  isBest: boolean("is_best").notNull().default(false),
}, (t) => ({ pk: primaryKey({ columns: [t.groupId, t.feedProductId] }) }));

export const competitionState = pgTable("competition_state", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastFullAt: timestamp("last_full_at", { withTimezone: true }),
  stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
});
