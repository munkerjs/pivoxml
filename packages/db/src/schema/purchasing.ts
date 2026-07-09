import { pgTable, uuid, text, integer, numeric, timestamp, index, boolean } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { suppliers } from "./app";
import { masterStockCards } from "./feeds";

/** Tenant başına tedarik/otomatik satın alma ayarları. Tek kayıt. */
export const purchasingSettings = pgTable("purchasing_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  autoEnabled: boolean("auto_enabled").notNull().default(false),   // düşük stoktan otomatik draft PO üret
  autoSend: boolean("auto_send").notNull().default(false),         // otomatik oluşturulan PO'yu tedarikçiye e-postayla gönder
  autoCron: text("auto_cron"),                                     // çalışma zamanlaması (cron); boşsa günde bir
  aiEmail: boolean("ai_email").notNull().default(false),           // e-posta metnini AI yazsın
  aiInstructions: text("ai_instructions"),                         // AI'ya ek ton/talimat
  requireSupplierStock: boolean("require_supplier_stock").notNull().default(true), // yalnız tedarikçide stoğu olanları sipariş et
  approvalThreshold: numeric("approval_threshold", { precision: 14, scale: 2 }).notNull().default("0"), // bu tutar üstü PO'lar onay ister (0=kapalı)
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Satın Alma Siparişi (PO). Bir tedarikçiden alınacak ürünleri toplayan belge.
 *  Durum akışı: draft → sent → confirmed → partial → received (veya cancelled). */
export const purchaseOrders = pgTable("purchase_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  code: text("code").notNull(),                                  // SA-2026-0001
  status: text("status").notNull().default("draft"),             // draft|sent|confirmed|partial|received|cancelled
  currency: text("currency").notNull().default("TRY"),
  note: text("note"),
  supplierEmail: text("supplier_email"),                         // gönderim anındaki e-posta (snapshot)
  itemCount: integer("item_count").notNull().default(0),
  total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
  paymentStatus: text("payment_status").notNull().default("unpaid"), // unpaid|partial|paid
  paidAmount: numeric("paid_amount", { precision: 14, scale: 2 }).notNull().default("0"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }), // eşik üstü PO'lar için onay zamanı
  sentAt: timestamp("sent_at", { withTimezone: true }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("purchase_orders_tenant_idx").on(t.tenantId),
  supplierIdx: index("purchase_orders_supplier_idx").on(t.supplierId),
}));

/** Mal kabul olayı — her teslimat ayrı kayıt (kısmi teslim geçmişi). */
export const goodsReceipts = pgTable("goods_receipts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("goods_receipts_tenant_idx").on(t.tenantId),
  poIdx: index("goods_receipts_po_idx").on(t.poId),
}));

/** Mal kabul olayının satırları — hangi kalemden ne kadar geldi. */
export const goodsReceiptLines = pgTable("goods_receipt_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  receiptId: uuid("receipt_id").notNull().references(() => goodsReceipts.id, { onDelete: "cascade" }),
  poItemId: uuid("po_item_id").references(() => purchaseOrderItems.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  qty: integer("qty").notNull().default(0),
}, (t) => ({
  receiptIdx: index("goods_receipt_lines_receipt_idx").on(t.receiptId),
}));

/** Tedarikçi CRM aktivitesi: not / görüşme günlüğü / hatırlatma-görev. */
export const supplierActivities = pgTable("supplier_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("note"), // note|call|email|meeting|task
  note: text("note").notNull().default(""),
  dueDate: timestamp("due_date", { withTimezone: true }), // görev/hatırlatma için
  done: boolean("done").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  supplierIdx: index("supplier_activities_supplier_idx").on(t.supplierId),
  tenantIdx: index("supplier_activities_tenant_idx").on(t.tenantId),
}));

/** PO satır kalemi. Ürün (MSC) opsiyonel — serbest kalem de girilebilir. */
export const purchaseOrderItems = pgTable("purchase_order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").references(() => masterStockCards.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  sku: text("sku"),
  supplierSku: text("supplier_sku"),
  qty: integer("qty").notNull().default(1),
  unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
  lineTotal: numeric("line_total", { precision: 14, scale: 2 }).notNull().default("0"),
  receivedQty: integer("received_qty").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("purchase_order_items_tenant_idx").on(t.tenantId),
  poIdx: index("purchase_order_items_po_idx").on(t.poId),
}));
