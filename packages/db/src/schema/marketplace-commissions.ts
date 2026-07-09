import { pgTable, uuid, text, numeric, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Pazaryeri kategori komisyon oranları (Trendyol vb. PDF/tablosundan). Kategori adı → komisyon %. */
export const marketplaceCommissions = pgTable("marketplace_commissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  marketplaceType: text("marketplace_type").notNull().default("trendyol"),
  category: text("category").notNull(),
  rate: numeric("rate", { precision: 5, scale: 2 }).notNull().default("0"), // komisyon yüzdesi
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("marketplace_commissions_tenant_idx").on(t.tenantId),
  uniq: uniqueIndex("marketplace_commissions_uniq").on(t.tenantId, t.marketplaceType, t.category),
}));
