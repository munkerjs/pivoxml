import { pgTable, uuid, text, boolean, integer, numeric, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { suppliers } from "./app";
import { masterStockCards } from "./feeds";

/** Dükkân portal profili — 1:1 suppliers. Yalnız portal-etkin (login'li) dükkânlarda var.
 *  Teslim modu / güvenlik payı Faz 2 (sipariş akışı) tarafından kullanılır. */
export const supplierPortal = pgTable("supplier_portal", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().unique().references(() => suppliers.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(true),
  productLimit: integer("product_limit").notNull().default(500),
  fulfillmentMode: text("fulfillment_mode").notNull().default("pickup"), // 'pickup' | 'dropship'
  safetyBuffer: integer("safety_buffer").notNull().default(0),
  priceVatMode: text("price_vat_mode").notNull().default("included"), // 'included' | 'excluded' — dükkânın fiyat girişi
  status: text("status").notNull().default("active"), // 'active' | 'suspended'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("supplier_portal_tenant_idx").on(t.tenantId),
}));

/** Dükkâna ÖZEL marka/kategori listesi — dükkânın ürün formundaki seçicileri besler.
 *  Tenant'ın product_catalog'unu ETKİLEMEZ. */
export const supplierCatalog = pgTable("supplier_catalog", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // 'brand' | 'category'
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uq: uniqueIndex("supplier_catalog_uq").on(t.tenantId, t.supplierId, t.kind, t.value),
}));

/** Dükkânın panelden girdiği ham ürünler. Barkod eşleşince mevcut msc_sources'a bağlanır
 *  (status=linked), eşleşmezse tenant inceleme kuyruğuna düşer (status=pending). */
export const supplierProducts = pgTable("supplier_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sku: text("sku"),
  barcode: text("barcode"),
  brand: text("brand"),
  category: text("category"),
  description: text("description"),
  price: numeric("price"), // dükkân fiyatı = tenant'ın maliyeti
  stock: integer("stock").notNull().default(0),
  supplyCommitment: boolean("supply_commitment").notNull().default(false), // "satılırsa tedarik ederim" taahhüdü
  deliveryDays: integer("delivery_days"), // tahmini teslimat süresi (gün) — dükkân girişinde zorunlu
  discoverable: boolean("discoverable").notNull().default(false), // Keşfet'te diğer dükkânlara görünsün mü
  discoverMarkupPct: numeric("discover_markup_pct", { precision: 6, scale: 2 }), // Keşfet komisyonu %; fiyat = price*(1+%/100) okuma anında
  images: jsonb("images").$type<string[]>().notNull().default([]),
  status: text("status").notNull().default("pending"), // 'pending' | 'linked' | 'rejected'
  mscId: uuid("msc_id").references(() => masterStockCards.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bySupplier: index("supplier_products_tenant_supplier_idx").on(t.tenantId, t.supplierId),
  byStatus: index("supplier_products_status_idx").on(t.tenantId, t.status),
  barcodeUq: uniqueIndex("supplier_products_barcode_uq").on(t.tenantId, t.supplierId, t.barcode),
}));

/** Faz 2: kanaldan gelen siparişin bir dükkâna manuel iletilen kaleminin snapshot'ı.
 *  Siparişler saklanmadığı için tetik anındaki veriler burada tutulur. */
export const supplierOrders = pgTable("supplier_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "cascade" }), // null = tenant kendi katalog ürününü karşılar (Keşfet katalog siparişi)
  buyerSupplierId: uuid("buyer_supplier_id"), // Keşfet: siparişi veren dükkân (varsa dükkânlar-arası sipariş)
  channelId: uuid("channel_id"),
  externalOrderNo: text("external_order_no").notNull(),
  customerName: text("customer_name"),
  productName: text("product_name").notNull(),
  barcode: text("barcode"),
  sku: text("sku"),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price"),
  mscId: uuid("msc_id"),
  fulfillmentMode: text("fulfillment_mode").notNull().default("pickup"),
  status: text("status").notNull().default("awaiting"), // awaiting|approved|shipped|delivered|rejected|cancelled
  trackingNumber: text("tracking_number"),
  cargoProvider: text("cargo_provider"),
  shippingCost: numeric("shipping_cost"), // tenant'ın bu sipariş için kendi kargo/teslim gideri (kargolarken girilir)
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bySupplier: index("supplier_orders_tenant_supplier_idx").on(t.tenantId, t.supplierId, t.status),
  byStatus: index("supplier_orders_tenant_status_idx").on(t.tenantId, t.status),
}));

/** Tenant'ın KENDİ ürünlerini (MSC) Keşfet'e koyması. Fiyat = ürünün nihai KDV-dahil fiyatı × (1+kâr%),
 *  yayın anında snapshot alınır; Keşfet'e özel stok. Shop'lar bunları "Platform" olarak görür. */
export const discoverListings = pgTable("discover_listings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  markupPct: numeric("markup_pct", { precision: 6, scale: 2 }).notNull().default("0"),
  price: numeric("price").notNull().default("0"), // Keşfet satış fiyatı (KDV dahil, kâr dahil) — snapshot
  stock: integer("stock").notNull().default(0),
  deliveryDays: integer("delivery_days"), // tahmini teslimat süresi (gün)
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uq: uniqueIndex("discover_listings_msc_uq").on(t.tenantId, t.mscId),
}));
