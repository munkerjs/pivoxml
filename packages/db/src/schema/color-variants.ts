import { pgTable, uuid, text, integer, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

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
