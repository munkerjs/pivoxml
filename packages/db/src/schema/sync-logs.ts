import { pgTable, uuid, text, numeric, integer, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";
import { masterStockCards } from "./feeds";

/** Kanal senkron kaydı: pazaryerine/siteye gönderilen fiyat/stok/yayın işlemlerinin izi.
 *  "En ufak değişiklikte kayıt" isteği — özellikle pazaryeri (Trendyol) fiyat/stok pushları. */
export const channelSyncLogs = pgTable("channel_sync_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").references(() => masterStockCards.id, { onDelete: "set null" }),
  sku: text("sku").notNull().default(""),          // pazaryerinde barkod; sitede SKU/ürün id metni
  action: text("action").notNull(),                 // price-stock | publish | stock-zero | unpublish | link
  salePrice: numeric("sale_price", { precision: 14, scale: 4 }),
  quantity: integer("quantity"),
  batchId: text("batch_id"),
  source: text("source").notNull().default("manual"), // feed-sync | manual | publish | adopt
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  chanIdx: index("sync_logs_channel_idx").on(t.channelId, t.createdAt),
  tenantIdx: index("sync_logs_tenant_idx").on(t.tenantId),
  // "Sırada Bekleyenler" son-hata alt-sorgusu: (channel_id, msc_id, action) + created_at → tek probe (migration 0140).
  chanMscActionIdx: index("sync_logs_channel_msc_action_idx").on(t.channelId, t.mscId, t.action, t.createdAt),
}));
