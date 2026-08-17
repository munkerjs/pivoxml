import { pgTable, uuid, text, numeric, integer, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";

/** AI ürün analizi ÇALIŞTIRMASI (kullanıcı-tetikli). Havuz ürünlerini LLM ile Satılabilir/Kararsız/
 *  Tavsiye etmiyorum diye sınıflandırır; "Geçmiş Analizler" bu tabloyu listeler. */
export const productAnalysisRuns = pgTable("product_analysis_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull().default("manual"),   // 'manual' | 'scheduled'
  status: text("status").notNull().default("running"),    // 'running' | 'success' | 'error'
  scope: text("scope").notNull().default(""),             // insana okunur kapsam etiketi (ör. "Tüm havuz · en iyi 500")
  productCount: integer("product_count").notNull().default(0),   // analiz edilen toplam
  doneCount: integer("done_count").notNull().default(0),         // şu ana kadar işlenen (canlı ilerleme)
  sellableCount: integer("sellable_count").notNull().default(0),
  uncertainCount: integer("uncertain_count").notNull().default(0),
  avoidCount: integer("avoid_count").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => ({ tenantIdx: index("pa_run_tenant_idx").on(t.tenantId, t.startedAt) }));

/** Bir çalıştırmada TEK ürünün AI verdikti + nedeni. Grid bunu gösterir; görsel/ad/fiyat gibi alanlar
 *  ANLIK KOPYALANIR (feed ürünü sonradan değişse/kalksa bile analiz anındaki hâli korunur). */
export const productAnalysisItems = pgTable("product_analysis_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => productAnalysisRuns.id, { onDelete: "cascade" }),
  feedProductId: uuid("feed_product_id"),   // havuz ürünü (İşleme başla bunu MSC'ye çevirir); ürün silinse null kalmaz ama FK yok (kalıcılık)
  name: text("name").notNull().default(""),
  brand: text("brand"),
  category: text("category"),
  priceConverted: numeric("price_converted", { precision: 14, scale: 2 }),
  stock: integer("stock"),
  image: text("image"),
  score: integer("score"),                  // ucuz ön-skor (referans)
  verdict: text("verdict").notNull(),        // 'sellable' | 'uncertain' | 'not_recommended'
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  runIdx: index("pa_item_run_idx").on(t.runId),
  runVerdictIdx: index("pa_item_run_verdict_idx").on(t.runId, t.verdict),
}));
