import { pgTable, uuid, text, integer, numeric, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { channels } from "./channels";
import { masterStockCards, feedProducts } from "./feeds";

/** Mağaza devralma taraması — her Woo ürünü için 1 satır (son tarama). Salt-analiz; kaynak değiştirmez. */
export const channelReconcileItems = pgTable("channel_reconcile_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wooId: integer("woo_id").notNull(),
  wooName: text("woo_name").notNull().default(""),
  sku: text("sku").notNull().default(""),
  wooPrice: numeric("woo_price", { precision: 14, scale: 4 }),
  wooStock: integer("woo_stock"),
  // Site (Woo) ürününün KDV oranı (tax_class→tax rate) + birleşik kategorisi — devralmada per-ürün kullanılır.
  wooVat: numeric("woo_vat", { precision: 6, scale: 2 }),
  wooCategory: text("woo_category"),
  matched: boolean("matched").notNull().default(false),
  feedName: text("feed_name"),
  feedSku: text("feed_sku"),
  costTry: numeric("cost_try", { precision: 14, scale: 4 }),
  listTry: numeric("list_try", { precision: 14, scale: 4 }),
  marginPct: numeric("margin_pct", { precision: 10, scale: 2 }),
  // Devralınca uygulanacak "bizim marj"ımız (feed default kâr marjı, yoksa tedarikçininki) + bu marjla önerilen satış fiyatı.
  feedMarginPct: numeric("feed_margin_pct", { precision: 6, scale: 2 }),
  proposedPrice: numeric("proposed_price", { precision: 14, scale: 4 }),
  // Faz 2 devralma: bağlanan MSC (+ MSC bu devralmada mı oluşturuldu — geri almada yalnız bunlar silinir).
  adoptedMscId: uuid("adopted_msc_id").references(() => masterStockCards.id, { onDelete: "set null" }),
  adoptedCreated: boolean("adopted_created").notNull().default(false),
  supplierCount: integer("supplier_count").notNull().default(0),
  // Eşleşme kalite/çözümü: name_sim = site adı ↔ havuz adı trigram benzerliği (0..1; düşük = muhtemel yanlış eşleşme).
  // matchStatus: 'auto' (otomatik) | 'confirmed' (kullanıcı doğruladı/aday seçti) | 'rejected' (yanlış, devralmaya girmez).
  // chosenFeedProductId: kullanıcının seçtiği havuz ürünü (en ucuz yerine); null = otomatik (en ucuz).
  nameSim: numeric("name_sim", { precision: 5, scale: 4 }),
  matchStatus: text("match_status").notNull().default("auto"),
  chosenFeedProductId: uuid("chosen_feed_product_id").references(() => feedProducts.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  chanIdx: index("reconcile_channel_idx").on(t.channelId),
  matchIdx: index("reconcile_channel_matched_idx").on(t.channelId, t.matched),
  tenantIdx: index("reconcile_tenant_idx").on(t.tenantId),
}));
