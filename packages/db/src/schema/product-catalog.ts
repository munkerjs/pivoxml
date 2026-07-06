import { pgTable, pgEnum, uuid, text, integer, timestamp, index, type AnyPgColumn } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Manuel ürün kataloğu türleri: marka, kategori, stok birimi, KDV oranı. */
export const productCatalogKind = pgEnum("product_catalog_kind", ["brand", "category", "unit", "vat"]);

/** Tenant'a özel manuel ürün katalog listeleri — Manuel Ürünler sayfasındaki sekmelerden yönetilir,
 *  yeni manuel ürün formunu (marka/kategori/birim/KDV) besler. Feed ürünlerini ETKİLEMEZ.
 *  Kategoriler HİYERARŞİK: parentId ile ağaç, sortOrder ile sıra (sürükle-bırak ile yönetilir).
 *  Benzersizlik (tenant, kind, value, parent) — migration'da coalesce'li unique index. */
export const productCatalog = pgTable("product_catalog", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: productCatalogKind("kind").notNull(),
  value: text("value").notNull(),
  parentId: uuid("parent_id").references((): AnyPgColumn => productCatalog.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("product_catalog_tenant_idx").on(t.tenantId),
  kindIdx: index("product_catalog_kind_idx").on(t.tenantId, t.kind),
  parentIdx: index("product_catalog_parent_idx").on(t.parentId),
}));
