import { pgTable, uuid, integer, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { orders } from "./orders";
import { masterStockCards } from "./feeds";
/** Bir siparişin tekrar çekilmesi stok tüketimini tekrarlamaz; gerçek düşümler denetlenebilir. */
export const orderManualStockLedger = pgTable("order_manual_stock_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  accountedQuantity: integer("accounted_quantity").notNull().default(0),
  mscDebited: integer("msc_debited").notNull().default(0),
  extraDebited: integer("extra_debited").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => ({ uniq: uniqueIndex("order_manual_stock_ledger_order_id_msc_id_key").on(t.orderId, t.mscId), tenantIdx: index("order_manual_stock_tenant_idx").on(t.tenantId) }));
