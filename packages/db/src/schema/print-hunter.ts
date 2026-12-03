import { pgTable, uuid, text, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

/** 3D Baskı Avcısı fikri (0220): satılan kart(lar)a tamamlayıcı, A1'de basılabilir ürün önerisi. data = AI alanları
 *  (neden, ölçü, gram/süre, malzeme, arama kelimeleri, kendi tasarım tarifi). status new|saved|rejected|created. */
export const printHunterIdeas = pgTable("print_hunter_ideas", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  sourceMscIds: uuid("source_msc_ids").array().notNull().default([]),
  title: text("title").notNull(),
  status: text("status").notNull().default("new"),
  data: jsonb("data").notNull().default({}),
  modelUrl: text("model_url"),
  createdMscId: uuid("created_msc_id").references(() => masterStockCards.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("print_hunter_ideas_tenant_idx").on(t.tenantId, t.status, t.createdAt)]);
