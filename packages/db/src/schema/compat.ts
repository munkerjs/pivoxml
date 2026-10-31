import { pgTable, uuid, text, integer, timestamp, index, uniqueIndex, primaryKey, jsonb } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

/** Uyumlu ürünler grubu: bir "cihaz" kartı (anchor) + tür (printer/label/laminator/marker). Motor önerir (auto),
 *  kullanıcı onaylar; onaylı gruplar siteye Pivomart `_pm_related` metası olarak yazılır (0178). */
export const compatGroups = pgTable("compat_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  anchorMscId: uuid("anchor_msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  reverseLabel: text("reverse_label").notNull(),
  status: text("status").notNull().default("suggested"), // suggested | approved | rejected
  source: text("source").notNull().default("auto"), // auto | manual
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decidedBy: uuid("decided_by"),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  pushError: text("push_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("compat_groups_uniq").on(t.tenantId, t.anchorMscId, t.kind),
  byStatus: index("compat_groups_status_idx").on(t.tenantId, t.status),
}));

export const compatGroupItems = pgTable("compat_group_items", {
  groupId: uuid("group_id").notNull().references(() => compatGroups.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  targetMscId: uuid("target_msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("suggested"), // suggested | approved | rejected
  source: text("source").notNull().default("auto"),
  score: integer("score").notNull().default(0),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.groupId, t.targetMscId] }),
  byTarget: index("compat_group_items_target_idx").on(t.tenantId, t.targetMscId),
}));

/** Yapay zeka kategori haritası: cihaz kategorisi → sarf/aksesuar kategorisi (AI önerir, kullanıcı onaylar; 0179).
 *  Taramada yalnız onaylı satırlar kullanılır; kind_key = compat_groups.kind. */
export const compatCategoryMap = pgTable("compat_category_map", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  deviceCategory: text("device_category").notNull(),
  supplyCategory: text("supply_category").notNull(),
  kindKey: text("kind_key").notNull(),
  label: text("label").notNull(),
  reverseLabel: text("reverse_label").notNull(),
  status: text("status").notNull().default("suggested"), // suggested | approved | rejected
  source: text("source").notNull().default("ai"), // ai | manual
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("compat_category_map_uniq").on(t.tenantId, t.deviceCategory, t.supplyCategory),
}));

/** Cihaz kartının son AI taraması: input_hash değişmedikçe AI'a tekrar sorulmaz. */
export const compatAiScans = pgTable("compat_ai_scans", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  inputHash: text("input_hash").notNull(),
  picks: integer("picks").notNull().default(0),
  error: text("error"),
  scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.tenantId, t.mscId] }),
}));

/** Hesap ayarı (gece otomatik tarama + saat) ve son tur özeti. */
export const compatAiState = pgTable("compat_ai_state", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  settings: jsonb("settings").notNull().default({}),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStats: jsonb("last_stats").notNull().default({}),
});
