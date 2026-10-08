import { pgTable, uuid, text, numeric, jsonb, timestamp, index, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";
import { masterStockCards } from "./feeds";

/** Ürün ölçü tahmini (AI/elle). Karta YAZILMAZ; basis_hash değişmedikçe AI'a yeniden gidilmez. */
export const mscDesiEstimates = pgTable("msc_desi_estimates", {
  mscId: uuid("msc_id").primaryKey().references(() => masterStockCards.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  en: numeric("en", { precision: 10, scale: 2 }),
  boy: numeric("boy", { precision: 10, scale: 2 }),
  yukseklik: numeric("yukseklik", { precision: 10, scale: 2 }),
  weight: numeric("weight", { precision: 12, scale: 3 }),
  source: text("source").notNull(), // 'ai' | 'manual'
  confidence: numeric("confidence", { precision: 4, scale: 2 }),
  basisHash: text("basis_hash"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("msc_desi_estimates_tenant_idx").on(t.tenantId) }));

/** Site + kargo ayarına göre hesaplanmış satır (Desi Analizi tablosu buradan okunur). */
export const desiAnalysisRows = pgTable("desi_analysis_rows", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  en: numeric("en", { precision: 10, scale: 2 }),
  boy: numeric("boy", { precision: 10, scale: 2 }),
  yukseklik: numeric("yukseklik", { precision: 10, scale: 2 }),
  weight: numeric("weight", { precision: 12, scale: 3 }),
  desi: numeric("desi", { precision: 10, scale: 2 }),
  desiSource: text("desi_source").notNull(),
  shippingCost: numeric("shipping_cost", { precision: 12, scale: 2 }),
  shippingToUs: numeric("shipping_to_us", { precision: 12, scale: 2 }),
  salePrice: numeric("sale_price", { precision: 12, scale: 2 }),
  saleExVat: numeric("sale_ex_vat", { precision: 12, scale: 2 }),
  netCost: numeric("net_cost", { precision: 12, scale: 2 }),
  netProfit: numeric("net_profit", { precision: 12, scale: 2 }),
  status: text("status").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.channelId, t.mscId] }),
  tenantChannelIdx: index("desi_analysis_rows_tenant_channel_idx").on(t.tenantId, t.channelId, t.status),
}));

export const desiAnalysisSettings = pgTable("desi_analysis_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  settings: jsonb("settings").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
