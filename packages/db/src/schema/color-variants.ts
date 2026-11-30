import { pgTable, uuid, text, integer, timestamp, index, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";
import { channels } from "./channels";

/** Elle renk grubu (0196): kart başına bir kayıt. group_key = grup kimliği (aynı gruptakiler aynı) | "none" = renk eşleştirmesine
 *  katma. Siteye Woo meta `_pm_color_group` / `_pm_color` / `_pm_color_hex` (Pivomart ≥0.2.38); kaydı olmayan kart = tema otomatik. */
export const mscColorVariants = pgTable("msc_color_variants", {
  mscId: uuid("msc_id").primaryKey().references(() => masterStockCards.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  groupKey: text("group_key").notNull(),
  color: text("color").notNull().default(""),
  hex: text("hex"),
  pos: integer("pos").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byGroup: index("msc_color_variants_group_idx").on(t.tenantId, t.groupKey),
}));

/** Varyasyonlu ürün (0209): elle renk grubunun bir sitedeki ANA ürünü (type=variable). Üye kartların yayınları
 *  (msc_publications) o ürünün varyasyonlarına bağlanır (woo_product_id = varyasyon, woo_parent_id = bu ürün). */
export const mscVariantParents = pgTable("msc_variant_parents", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  groupKey: text("group_key").notNull(),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wooProductId: integer("woo_product_id"),
  title: text("title").notNull().default(""),
  attributeId: integer("attribute_id"),
  mediaIds: integer("media_ids").array().notNull().default([]),
  retiredIds: integer("retired_ids").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ columns: [t.groupKey, t.channelId] }),
  byChannel: index("msc_variant_parents_channel_idx").on(t.tenantId, t.channelId),
}));
