import { pgTable, uuid, text, integer, boolean, numeric, timestamp, index, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";

/** Pazaryeri mağaza aynası (0201): satıcının pazaryerindeki TÜM ürünleri (panelden gönderilmeyenler dahil). */
export const mpStoreProducts = pgTable("mp_store_products", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  barcode: text("barcode").notNull(),
  title: text("title").notNull().default(""),
  stockCode: text("stock_code"),
  brand: text("brand"),
  category: text("category"),
  image: text("image"),
  productUrl: text("product_url"),
  salePrice: numeric("sale_price", { precision: 14, scale: 2 }),
  listPrice: numeric("list_price", { precision: 14, scale: 2 }),
  quantity: integer("quantity").notNull().default(0),
  vatRate: numeric("vat_rate", { precision: 6, scale: 2 }),
  commission: numeric("commission", { precision: 6, scale: 2 }),
  /** on_sale | off_sale | out_of_stock | archived | locked | blacklisted | rejected | pending */
  status: text("status").notNull(),
  statusReason: text("status_reason"),
  contentId: text("content_id"),
  modifiedAt: timestamp("modified_at", { withTimezone: true }),
  /** Buybox (0202): bizim sıramız (1 = buybox bizde), kazanan fiyat, ikinci fiyat, birden çok satıcı var mı. */
  buyboxOrder: integer("buybox_order"),
  buyboxPrice: numeric("buybox_price", { precision: 14, scale: 2 }),
  buyboxSecond: numeric("buybox_second", { precision: 14, scale: 2 }),
  buyboxMulti: boolean("buybox_multi"),
  buyboxAt: timestamp("buybox_at", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.channelId, t.barcode] }), tenantChannelIdx: index("mp_store_products_tenant_channel_idx").on(t.tenantId, t.channelId, t.status) }));

export const mpStoreSync = pgTable("mp_store_sync", {
  channelId: uuid("channel_id").primaryKey().references(() => channels.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  runningSince: timestamp("running_since", { withTimezone: true }),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  total: integer("total").notNull().default(0),
  error: text("error"),
  errorAt: timestamp("error_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
