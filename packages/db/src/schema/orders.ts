import { pgTable, pgEnum, uuid, text, boolean, numeric, integer, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

// Sipariş kaynağı = kanalın türü. SmartStore ve shop (dükkan) ileriye dönük yer tutar;
// Faz 1 senkronu yalnız woocommerce + 3 pazaryeri yazar.
export const orderSource = pgEnum("order_source", ["woocommerce", "smartstore", "trendyol", "hepsiburada", "n11", "shop"]);
// Sağlayıcıların farklı durum sözlükleri tek normalleştirilmiş kümeye indirgenir.
// NOT: billing.ts zaten "order_status" adını kullanıyor → çakışmamak için "sales_order_status".
export const salesOrderStatus = pgEnum("sales_order_status", ["pending", "processing", "shipped", "delivered", "cancelled", "returned", "refunded"]);

/** Tüm kanalların (Woo + pazaryeri) siparişlerinin aktığı birleşik havuz.
 *  Worker periyodik senkronla dış API'lerden çekip uniq anahtarla upsert eder;
 *  kâr, senkron anındaki maliyetle hesaplanıp DONAR (tarihsel doğruluk). */
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  source: orderSource("source").notNull(),
  channelId: uuid("channel_id"), // hangi kanaldan geldi (channels.id) — null olabilir
  channelName: text("channel_name"), // kanal adı snapshot'ı — YALNIZ kanal silinince doldurulur (kâr raporu adı korusun, M28)
  externalOrderNo: text("external_order_no").notNull(), // sağlayıcıdaki tekil id (dedup anahtarı)
  orderNumber: text("order_number"), // kullanıcıya gösterilen sipariş no
  orderDate: timestamp("order_date", { withTimezone: true }),
  status: text("status"), // ham sağlayıcı durumu
  normalizedStatus: salesOrderStatus("normalized_status").notNull().default("pending"),
  customerName: text("customer_name"),
  customerEmail: text("customer_email"),
  customerPhone: text("customer_phone"),
  customerTaxId: text("customer_tax_id"), // TCKN/VKN (best-effort; filtre + fatura)
  currency: text("currency").notNull().default("TRY"),
  totalAmount: numeric("total_amount", { precision: 14, scale: 2 }),
  costTotal: numeric("cost_total", { precision: 14, scale: 2 }),     // Σ (birim net maliyet × adet), KDV hariç
  profitTotal: numeric("profit_total", { precision: 14, scale: 2 }), // NET kâr = brüt marj − komisyon − kargo (KDV hariç, donmuş)
  commissionTotal: numeric("commission_total", { precision: 14, scale: 2 }), // pazaryeri komisyonu (KDV-dahil satış × oran)
  shippingCost: numeric("shipping_cost", { precision: 14, scale: 2 }),        // tahmini kargo (desi → en ucuz taşıyıcı, KDV hariç)
  profitSource: text("profit_source"),                              // 'msc' | 'pool' (bekleme havuzu) | null (eşleşmedi)
  shippingAddress: text("shipping_address"),
  cargoProvider: text("cargo_provider"),
  cargoTrackingNumber: text("cargo_tracking_number"),
  note: text("note"),
  raw: jsonb("raw"), // sağlayıcı ham gövdesi (detay/geri-yazma için)
  readOnly: boolean("read_only").notNull().default(false), // pazaryeri satırları Faz 1'de salt-okunur
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byDate: index("orders_tenant_date_idx").on(t.tenantId, t.orderDate),
  byStatus: index("orders_tenant_status_idx").on(t.tenantId, t.normalizedStatus),
  bySource: index("orders_tenant_source_idx").on(t.tenantId, t.source),
  uniq: uniqueIndex("orders_dedup_uniq").on(t.tenantId, t.source, t.channelId, t.externalOrderNo),
}));

/** Sipariş kalemi. Kâr = (unitPrice - unitCost) × quantity, senkron anında hesaplanır. */
export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  productName: text("product_name"),
  sku: text("sku"),
  barcode: text("barcode"),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 14, scale: 2 }),
  mscId: uuid("msc_id"),
  unitCost: numeric("unit_cost", { precision: 14, scale: 2 }),
  lineProfit: numeric("line_profit", { precision: 14, scale: 2 }),
  // Sipariş geldiğinde kartta etkin otomatik fiyat (KDV hariç) + kuralı — donmuş (0177). NULL = otomatik fiyat yoktu.
  repricePrice: numeric("reprice_price", { precision: 14, scale: 4 }),
  repriceRuleId: uuid("reprice_rule_id"),
}, (t) => ({
  byOrder: index("order_items_order_idx").on(t.orderId),
}));
