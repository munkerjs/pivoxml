import { pgTable, uuid, text, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards, feedProducts } from "./feeds";

/** Yapay zeka ürün analizi sonucu (sektör/trend/SEO/GEO/tahmin...). Yapılandırılmış bölümler. */
export interface AnalysisResult {
  summary: string;                                    // kısa genel değerlendirme
  keywords: string[];                                 // içerik/SEO anahtar kelimeleri
  trends: string[];                                   // trend tahmini
  marketing: string[];                                // pazarlama stratejisi maddeleri
  contentHierarchy: string[];                         // önerilen içerik hiyerarşisi
  seo: string[];                                      // SEO optimizasyon notları
  geo: string[];                                      // GEO (üretken motor) optimizasyon notları
  humanizer: string[];                                // açıklama üretimi için humanizer kalıpları
  salesForecast: { period: string; note: string }[]; // geçmiş/gelecek yıl satış tahminleri
  stockMonths: string[];                              // stok yapılması önerilen aylar
  marketingMonths: string[];                          // dijital pazarlama önerilen ayları
  sector: string;                                     // geniş sektör analizi (paragraf)
}

/** Ürün analizi kaydı. Feed ürününe (öncelik) veya kaynaksız MSC'ye anahtarlanır → tüm görünümlerde ortak. */
export const productAnalyses = pgTable("product_analyses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").references(() => masterStockCards.id, { onDelete: "cascade" }),
  feedProductId: uuid("feed_product_id").references(() => feedProducts.id, { onDelete: "cascade" }),
  result: jsonb("result").$type<AnalysisResult>().notNull(),
  model: text("model"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("product_analyses_tenant_idx").on(t.tenantId),
  // Nullable kolonlarda benzersizlik: Postgres NULL'ları ayrı sayar → çoklu null serbest, dolu değerler tekil.
  mscUniq: uniqueIndex("product_analyses_msc_uniq").on(t.mscId),
  feedUniq: uniqueIndex("product_analyses_feed_uniq").on(t.feedProductId),
}));
