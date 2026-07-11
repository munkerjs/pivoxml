import { pgTable, uuid, text, boolean, numeric, integer, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { jsonb } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

export interface ExportRuleCondition { field: string; op: string; value: string }
export interface ExportRules {
  enabled: boolean;
  logic: "and" | "or";
  marginType: "percent" | "fixed";
  marginValue: number;
  conditions: ExportRuleCondition[];
}

// Dışa Aktar: seçilen ürünlerden (MSC) üretilen, marjlı + kura duyarlı, zamanlanmış XML feed'ler.
export const exportFeeds = pgTable("export_feeds", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),            // yayınlanma durumu
  currency: text("currency").notNull().default("TRY"),               // TRY | USD | EUR | GBP
  cronExpr: text("cron_expr").notNull().default("manual"),           // manuel veya cron ifadesi
  // Alan eşleme: [{ tag, source, adjustType?, adjustPct?, discountPct? }, ...].
  // Fiyat kaynaklarında (price/priceExVat) adjustType 'discount'|'markup' + adjustPct standart fiyata uygulanır.
  // discountPct = eski alanların geriye-dönük iskonto değeri (adjustType yoksa iskonto sayılır).
  fields: jsonb("fields").$type<{ tag: string; source: string; adjustType?: "discount" | "markup"; adjustPct?: number; discountPct?: number }[]>().notNull().default([]),
  // Ürün dahil etme kuralları: koşula uyan TÜM MSC'ler otomatik XML'e girer (kalem kalem eklemeye ek/alternatif).
  // { enabled, logic: 'and'|'or', marginType: 'percent'|'fixed', marginValue, conditions: [{field, op, value}] }
  rules: jsonb("rules").$type<ExportRules | null>(),
  // IP kısıtlaması: dolu ise yalnız listedeki IP'ler /api/export/<token>'a erişebilir (boş = herkes).
  allowedIps: jsonb("allowed_ips").$type<string[] | null>(),
  // Açıksa stoğu 0 (veya altı) ürünler XML'e HİÇ girmez — kalem eklenmiş olsa bile (dinamik).
  excludeOutOfStock: boolean("exclude_out_of_stock").notNull().default(true),
  token: text("token").notNull(),                                    // public URL gizli anahtarı
  generatedXml: text("generated_xml"),                               // son üretilen XML (route bundan servis eder)
  itemCount: integer("item_count").notNull().default(0),
  fxRate: numeric("fx_rate", { precision: 12, scale: 6 }),           // son üretimde kullanılan kur
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("export_feeds_tenant_idx").on(t.tenantId),
  tokenIdx: uniqueIndex("export_feeds_token_idx").on(t.token),
}));

export const exportFeedItems = pgTable("export_feed_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  exportId: uuid("export_id").notNull().references(() => exportFeeds.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  marginType: text("margin_type").notNull().default("percent"),      // percent | fixed
  marginValue: numeric("margin_value", { precision: 12, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  exportIdx: index("export_feed_items_export_idx").on(t.exportId),
  uniq: uniqueIndex("export_feed_items_uniq").on(t.exportId, t.mscId),
}));
