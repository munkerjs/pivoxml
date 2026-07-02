import { pgTable, pgEnum, uuid, boolean, integer, numeric, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards, feedProducts, supplierFeeds } from "./feeds";
import { suppliers } from "./app";

/** Bir MSC'nin (satılabilir ürün) bağlı olduğu tedarikçi kaynakları (feed ürünleri). */
export const mscSources = pgTable("msc_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  feedProductId: uuid("feed_product_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").references(() => supplierFeeds.id, { onDelete: "set null" }),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  isPrimary: boolean("is_primary").notNull().default(false),
  priority: integer("priority").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("msc_sources_msc_idx").on(t.mscId),
  uniq: uniqueIndex("msc_sources_msc_feed_uniq").on(t.mscId, t.feedProductId),
  feedUniq: uniqueIndex("msc_sources_feed_uniq").on(t.feedProductId),
}));

export const mergeSuggestionMethod = pgEnum("merge_suggestion_method", ["barcode", "trigram"]);
export const mergeSuggestionStatus = pgEnum("merge_suggestion_status", ["pending", "merged", "rejected"]);

/** Yayınlanan bir MSC'ye eklenebilecek aday tedarikçi kaynağı önerileri. */
export const mergeSuggestions = pgTable("merge_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  candidateFeedProductId: uuid("candidate_feed_product_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  method: mergeSuggestionMethod("method").notNull(),
  score: numeric("score", { precision: 4, scale: 3 }).notNull().default("0"),
  status: mergeSuggestionStatus("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("merge_suggestions_msc_idx").on(t.mscId),
  statusIdx: index("merge_suggestions_status_idx").on(t.tenantId, t.status),
  uniq: uniqueIndex("merge_suggestions_pair_uniq").on(t.mscId, t.candidateFeedProductId),
}));
