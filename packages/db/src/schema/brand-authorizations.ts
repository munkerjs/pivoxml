import { pgTable, uuid, text, boolean, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tenants } from "./foundation";

/**
 * Marka-bazlı "Yetkili Satıcı" beyanı (+ opsiyonel yetki belgesi URL'i).
 *
 * Marka bu sistemde VARLIK DEĞİL — `master_stock_cards.brand` serbest metin. Bu yüzden beyan
 * (tenant, normalize edilmiş marka adı) ile anahtarlanır: `(tenant_id, lower(brand))` tekildir.
 * Bir tenant "Casio Yetkili Bayisiyim" der + PDF/görsel yükler; Velocity eklentisi ürünün markasını
 * bununla eşleştirip ürün detayında "Yetkili Satıcı" kartını (opsiyonel belge popup'ı) basar.
 * Belge pivoxml `public/uploads` altında barınır; sitelere MUTLAK URL push edilir.
 */
export const brandAuthorizations = pgTable("brand_authorizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  brand: text("brand").notNull(),
  isAuthorized: boolean("is_authorized").notNull().default(true),
  documentUrl: text("document_url").notNull().default(""),
  documentTitle: text("document_title").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("brand_auth_tenant_idx").on(t.tenantId),
  // Tekillik markanın küçük-harf halinde (Casio/CASİO/casio tek satır).
  brandUniq: uniqueIndex("brand_auth_tenant_brand_uniq").on(t.tenantId, sql`lower(${t.brand})`),
}));
