import { pgTable, uuid, text, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { orders } from "./orders";
import { shippingCarriers } from "./shipping";

/** Bir sipariş için oluşturulmuş kargo gönderisi (barkod/etiket/takip). Ayrı tablo: yeniden basım + iptal + geçmiş + büyük etiket verisi. */
export const orderShipments = pgTable("order_shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  carrierId: uuid("carrier_id").references(() => shippingCarriers.id, { onDelete: "set null" }),
  providerType: text("provider_type").notNull(),
  trackingNo: text("tracking_no"),
  barcode: text("barcode"),
  labelFormat: text("label_format"),   // html|pdf|zpl|png
  labelData: text("label_data"),       // base64 (pdf/zpl/png) veya null (html runtime üretir)
  status: text("status").notNull().default("created"),
  rawResponse: jsonb("raw_response"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ byOrder: index("order_shipments_order_idx").on(t.orderId) }));
