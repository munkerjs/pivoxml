import { pgTable, uuid, text, boolean, numeric, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** Kargo firması — desi aralıklarına göre tarifelenir + isteğe bağlı ekstra ücretler + gönderi entegrasyonu. */
export const shippingCarriers = pgTable("shipping_carriers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  // Tarife/ekstra tutarları KDV HARİÇ girilir; bu oran hesapta üzerine eklenir.
  vatRate: numeric("vat_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  // ——— Sevkiyat entegrasyonu ———
  providerType: text("provider_type").notNull().default("manual"), // manual|mng|aras|yurtici|hepsijet
  credentialsEnc: text("credentials_enc"),                          // encryptSecret(JSON.stringify(creds))
  senderInfo: jsonb("sender_info").$type<Record<string, string>>().notNull().default({}),
  testMode: boolean("test_mode").notNull().default(true),
  shippingEnabled: boolean("shipping_enabled").notNull().default(false), // "Sevkiyatta kullanılabilir"
  // Takip URL şablonu — {tracking} yer tutuculu (ör. https://kargotakip.aras.com.tr/?code={tracking}).
  // Bir kez tanımlanır; kargolayınca url = şablon.replace('{tracking}', takip_no) → Woo _vst_tracking_url.
  trackingUrlTemplate: text("tracking_url_template").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("shipping_carriers_tenant_idx").on(t.tenantId) }));

/** Desi aralığı → tutar (min ≤ desi ≤ max). */
export const shippingTiers = pgTable("shipping_tiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  carrierId: uuid("carrier_id").notNull().references(() => shippingCarriers.id, { onDelete: "cascade" }),
  minDesi: numeric("min_desi", { precision: 10, scale: 2 }).notNull().default("0"),
  maxDesi: numeric("max_desi", { precision: 10, scale: 2 }).notNull().default("0"),
  price: numeric("price", { precision: 12, scale: 2 }).notNull().default("0"),
}, (t) => ({ carrierIdx: index("shipping_tiers_carrier_idx").on(t.carrierId) }));

/** Firmaya ait sabit ekstra ücretler (ör. yakıt/hizmet bedeli). */
export const shippingExtras = pgTable("shipping_extras", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  carrierId: uuid("carrier_id").notNull().references(() => shippingCarriers.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  // kind='fixed' → amount ₺ sabit; kind='percent' → amount, seçilen desi tutarının yüzdesi.
  kind: text("kind").notNull().default("fixed"),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull().default("0"),
}, (t) => ({ carrierIdx: index("shipping_extras_carrier_idx").on(t.carrierId) }));
