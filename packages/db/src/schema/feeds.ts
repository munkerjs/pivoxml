import { pgTable, pgEnum, uuid, text, boolean, integer, bigint, numeric, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { suppliers } from "./app";

/** "Varyanta böl": bir ürün düğümündeki renk/beden satırlarını AYRI havuz ürünlerine patlatma ayarı.
 *  Tüm yollar feed'den SEÇİLEBİLİR (XmlExplorer). listPath = tekrarlayan varyant düğümü (ürün düğümüne göreli,
 *  ör. "variants.variant"). colorPath/sizePath/stockPath = varyant düğümüne GÖRELİ alan yolları (ör. kardelen
 *  self-describing yapısında "value1"/"value2"/"quantity"; doğrudan-alanlı feed'de "color"/"size"/"stock").
 *  colorPath/sizePath BOŞSA motor eski self-describing (nameN/valueN) çözümüne düşer: sizeLabel/colorLabel
 *  etiketleriyle eksen bulur (geriye-uyum + tutarsız sıralı feed'lerde dayanıklılık).
 *  Ad = ürün adı + Renk(başlık büyük) + Beden(verbatim); SKU = matchValue + "_" + Beden. */
export interface VariantSplitConfig {
  enabled: boolean;
  listPath: string;
  colorPath?: string;
  sizePath?: string;
  stockPath: string;
  sizeLabel?: string;
  colorLabel?: string;
}

export const feedMatchMethod = pgEnum("feed_match_method", ["sku_sku", "barcode_barcode", "xmlid_sku", "xmlid_barcode"]);
export const feedCurrency = pgEnum("feed_currency", ["TRY", "USD", "EUR", "GBP"]);
export const feedFxSource = pgEnum("feed_fx_source", ["tcmb", "manual", "xml"]);
export const feedSourceType = pgEnum("feed_source_type", ["xml", "scraper"]);
export const mscMarginType = pgEnum("msc_margin_type", ["percent", "fixed", "multiplier"]);
export const mscPriceStrategy = pgEnum("msc_price_strategy", ["cheapest", "primary", "manual"]);
export const mscStockStrategy = pgEnum("msc_stock_strategy", ["sum", "price_source", "max"]);

export const supplierFeeds = pgTable("supplier_feeds", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sourceType: feedSourceType("source_type").notNull().default("xml"),
  xmlUrl: text("xml_url").notNull().default(""),
  status: boolean("status").notNull().default(true),
  productBatchSize: integer("product_batch_size").notNull().default(500),
  matchMethod: feedMatchMethod("match_method").notNull().default("sku_sku"),
  productNodePath: text("product_node_path"),
  authUsername: text("auth_username"),
  authPasswordEnc: text("auth_password_enc"),
  authHeaders: jsonb("auth_headers").$type<Record<string, string>>().notNull().default({}),
  encoding: text("encoding").notNull().default("UTF-8"),
  userAgent: text("user_agent"),
  proxyIp: text("proxy_ip"),
  newProductDays: integer("new_product_days").notNull().default(0),
  pricesIncludeVat: boolean("prices_include_vat").notNull().default(false),
  discountsEnabled: boolean("discounts_enabled").notNull().default(true),
  defaultProfitMargin: numeric("default_profit_margin", { precision: 6, scale: 2 }),
  fallbackCurrency: feedCurrency("fallback_currency").notNull().default("TRY"),
  // Feed-BAZLI sayı biçimi: numStrOrNull'a geçer. 'auto' = sezgisel, 'comma' = virgül ondalık, 'dot' = nokta ondalık.
  // Feed'ler ayracı çelişkili kullandığı için GLOBAL çözülemez (bkz. migration 0134).
  numberFormat: text("number_format").notNull().default("auto"),
  // PARA BİRİMİ bazlı biçim override ({"USD":"dot","TRY":"comma"}). Çözüm önceliği: ürün > para-birimi > feed (0135).
  numberFormatByCurrency: jsonb("number_format_by_currency").$type<Record<string, string>>().notNull().default({}),
  fxSource: feedFxSource("fx_source").notNull().default("tcmb"),
  fxManualUsd: numeric("fx_manual_usd", { precision: 12, scale: 4 }),
  fxManualEur: numeric("fx_manual_eur", { precision: 12, scale: 4 }),
  fxManualGbp: numeric("fx_manual_gbp", { precision: 12, scale: 4 }),
  fxXmlUsdAttr: text("fx_xml_usd_attr"),
  fxXmlEurAttr: text("fx_xml_eur_attr"),
  fxXmlGbpAttr: text("fx_xml_gbp_attr"),
  scheduleStatus: boolean("schedule_status").notNull().default(false),
  cronExpr: text("cron_expr"),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  sampleCache: jsonb("sample_cache"),
  sampleCachedAt: timestamp("sample_cached_at", { withTimezone: true }),
  // Renk/beden varyantlarını ayrı havuz ürünlerine böl (null/enabled=false → eski davranış: düğüm başına tek ürün).
  variantSplit: jsonb("variant_split").$type<VariantSplitConfig | null>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("supplier_feeds_tenant_idx").on(t.tenantId),
  supplierIdx: index("supplier_feeds_supplier_idx").on(t.supplierId),
}));

export const feedFieldMappings = pgTable("feed_field_mappings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  targetField: text("target_field").notNull(),
  sourcePath: text("source_path").notNull().default(""),
  sourcePaths: jsonb("source_paths").$type<string[]>(),
  combineMode: text("combine_mode").notNull().default("join"),
  combineSeparator: text("combine_separator").notNull().default(""),
  isAttribute: boolean("is_attribute").notNull().default(false),
  multiValueStrategy: text("multi_value_strategy").notNull().default("direct"),
  defaultValue: text("default_value"),
  affixValue: text("affix_value"),
  affixSide: text("affix_side").notNull().default("right"),
  // Metin Sil: değerden çıkarılacak sabit metin(ler), | ile ayrılır (ör. "- Ücretsiz Sevk").
  stripText: text("strip_text"),
  transforms: jsonb("transforms").$type<string[]>().notNull().default([]),
  required: boolean("required").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  feedIdx: index("feed_field_mappings_feed_idx").on(t.feedId),
}));

export const feedFilterRules = pgTable("feed_filter_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  conditionLogic: text("condition_logic").notNull().default("and"),
  actionType: text("action_type").notNull(),
  actionConfig: jsonb("action_config").$type<{ field?: string; value?: string }>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  feedIdx: index("feed_filter_rules_feed_idx").on(t.feedId),
}));

export const feedFilterConditions = pgTable("feed_filter_conditions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  ruleId: uuid("rule_id").notNull().references(() => feedFilterRules.id, { onDelete: "cascade" }),
  sourcePath: text("source_path").notNull(),
  operator: text("operator").notNull().default("eq"),
  compareValue: text("compare_value"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  ruleIdx: index("feed_filter_conditions_rule_idx").on(t.ruleId),
}));

export const feedProducts = pgTable("feed_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  name: text("name"),
  sku: text("sku"),
  matchValue: text("match_value").notNull().default(""),
  category: text("category"),
  gtin: text("gtin"),
  mpn: text("mpn"),
  brand: text("brand"),
  description: text("description"),
  shortDescription: text("short_description"),
  sefUrl: text("sef_url"),
  metaTitle: text("meta_title"),
  metaDescription: text("meta_description"),
  price: numeric("price", { precision: 14, scale: 4 }),
  priceConverted: numeric("price_converted", { precision: 14, scale: 4 }),
  // Ham (parse ÖNCESİ) fiyat metni — Fiyat Denetimi'nde ham→çözülmüş göstermek + feed'i baştan çalıştırmadan
  // yeniden hesap için (0135). Eski satırlarda NULL; sonraki ingest doldurur.
  priceRaw: text("price_raw"),
  // ÜRÜN-bazlı sayı biçimi override ('auto'/'comma'/'dot'). NULL = override yok. INGEST bu kolonu EZMEZ (0135).
  numberFormat: text("number_format"),
  currency: text("currency"),
  vat: numeric("vat", { precision: 6, scale: 2 }),
  stock: integer("stock"),
  minOrder: integer("min_order"),
  maxOrder: integer("max_order"),
  stockUnit: text("stock_unit"),
  en: numeric("en", { precision: 12, scale: 3 }),
  boy: numeric("boy", { precision: 12, scale: 3 }),
  yukseklik: numeric("yukseklik", { precision: 12, scale: 3 }),
  genislik: numeric("genislik", { precision: 12, scale: 3 }),
  weight: numeric("weight", { precision: 12, scale: 3 }),
  extraShipping: numeric("extra_shipping", { precision: 12, scale: 2 }),
  discount1: numeric("discount1", { precision: 6, scale: 2 }),
  discount2: numeric("discount2", { precision: 6, scale: 2 }),
  discount3: numeric("discount3", { precision: 6, scale: 2 }),
  discount4: numeric("discount4", { precision: 6, scale: 2 }),
  discount5: numeric("discount5", { precision: 6, scale: 2 }),
  images: jsonb("images").$type<string[]>().notNull().default([]),
  status: boolean("status").notNull().default(true),
  dataHash: text("data_hash"),
  lastSeenRunId: uuid("last_seen_run_id"),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  customValues: jsonb("custom_values").$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  feedIdx: index("feed_products_feed_idx").on(t.feedId),
  matchIdx: uniqueIndex("feed_products_match_uniq").on(t.feedId, t.matchValue),
  removedIdx: index("feed_products_removed_idx").on(t.feedId, t.removedAt),
  // Tenant-geneli havuz sorguları (sayım, dışa-aktar ürün seçici, kârlılık/analiz) en büyük tabloyu
  // seq-scan etmesin — feedId'li indexler tenant-only aramada kullanılamıyordu (L83, migration 0127).
  tenantIdx: index("feed_products_tenant_idx").on(t.tenantId),
}));

export const feedProductHistory = pgTable("feed_product_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  price: numeric("price", { precision: 14, scale: 4 }),
  stock: integer("stock"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  productIdx: index("feed_product_history_product_idx").on(t.productId),
  recordedIdx: index("feed_product_history_recorded_idx").on(t.recordedAt),
  productRecordedIdx: index("feed_product_history_product_recorded_idx").on(t.productId, t.recordedAt),
}));

export const feedRuns = pgTable("feed_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull().default("manual"),
  status: text("status").notNull().default("running"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  readCount: integer("read_count").notNull().default(0),
  insertedCount: integer("inserted_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  errorMessage: text("error_message"),
  processedCount: integer("processed_count").notNull().default(0),
  totalBytes: bigint("total_bytes", { mode: "number" }).notNull().default(0),
  lastRef: text("last_ref"),
  lastName: text("last_name"),
  lastImage: text("last_image"),
  cancelRequested: boolean("cancel_requested").notNull().default(false),
}, (t) => ({
  feedIdx: index("feed_runs_feed_idx").on(t.feedId),
}));

export const feedRunEvents = pgTable("feed_run_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => feedRuns.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").notNull().references(() => supplierFeeds.id, { onDelete: "cascade" }),
  level: text("level").notNull().default("warn"),
  type: text("type").notNull(),
  productRef: text("product_ref"),
  productName: text("product_name"),
  productSku: text("product_sku"),
  productPrice: text("product_price"),
  productStock: text("product_stock"),
  productCurrency: text("product_currency"),
  productStockUnit: text("product_stock_unit"),
  productVat: text("product_vat"),
  message: text("message").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  runIdx: index("feed_run_events_run_idx").on(t.runId),
}));

/** Master Stok Kartı (MSC): satmaya karar verdiğimiz ürün. 1:1 kaynak feed ürününe bağlı (ileride çoklu tedarikçi). */
/** Ürün videosu: YouTube (11 karakterlik video kimliği) ya da PivoXML'e yüklenmiş dosya (/uploads/videos/…). */
export type MscVideo =
  | { kind: "youtube"; id: string; title?: string }
  | { kind: "file"; url: string; name: string; size: number; mime: string; title?: string };

/** Baskılı ürünün kaynak 3D modeli (lisans izlenebilirliği). */
export interface MscBulkOrderConfig { mode: "default" | "show" | "hide"; label?: string; text?: string; url?: string; minQty?: number; wa?: string }
export interface MscPersonalizationConfig {
  enabled: boolean;
  fields: { id: string; type: string; label: string; required: boolean; help?: string; placeholder?: string; maxLength?: number;
    options?: { label: string; price?: number; hex?: string }[]; price?: number; accept?: string[]; maxMb?: number }[];
}
export interface MscPrintFileRef { id: string; name: string; ext: string; size: number; at: string }
/** Baskılı ürünün kaynak 3D modeli (lisans izlenebilirliği) + kartın kendi üretim dosyaları (gizli klasör). Elle yüklenen
 *  dosyayla açılan kartta url/site boş olabilir. */
export interface MscPrintSource { url: string; site: string; license: string; commercial: "allowed" | "forbidden" | "unknown"; designer?: string; licenseAck?: boolean; at: string; files?: MscPrintFileRef[] }

export const masterStockCards = pgTable("master_stock_cards", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").references(() => supplierFeeds.id, { onDelete: "set null" }),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  sourceFeedProductId: uuid("source_feed_product_id").references(() => feedProducts.id, { onDelete: "set null" }),
  // Temel Bilgiler
  name: text("name").notNull().default(""),
  sku: text("sku"),
  barcode: text("barcode"),
  modelNo: text("model_no"),
  brand: text("brand"),
  category: text("category"),
  shortDescription: text("short_description"),
  longDescription: text("long_description"),
  published: boolean("published").notNull().default(false),
  // Fiyatlandırma
  listPrice: numeric("list_price", { precision: 14, scale: 4 }),
  costCurrency: text("cost_currency").notNull().default("TRY"),
  fxRate: numeric("fx_rate", { precision: 14, scale: 6 }).notNull().default("1"),
  discount1: numeric("discount1", { precision: 6, scale: 2 }),
  discount2: numeric("discount2", { precision: 6, scale: 2 }),
  discount3: numeric("discount3", { precision: 6, scale: 2 }),
  discount4: numeric("discount4", { precision: 6, scale: 2 }),
  discount5: numeric("discount5", { precision: 6, scale: 2 }),
  supplierMargin: numeric("supplier_margin", { precision: 6, scale: 2 }),
  marginValue: numeric("margin_value", { precision: 14, scale: 4 }),
  marginType: mscMarginType("margin_type").notNull().default("percent"),
  priceStrategy: mscPriceStrategy("price_strategy").notNull().default("primary"),
  stockStrategy: mscStockStrategy("stock_strategy").notNull().default("price_source"),
  repricePrice: numeric("reprice_price", { precision: 14, scale: 4 }),
  repriceRuleId: uuid("reprice_rule_id"),
  repriceUpdatedAt: timestamp("reprice_updated_at", { withTimezone: true }),
  /** 'ceiling' = "rakibin altına in" (kanal fiyatı min(reprice, baz+kurallar); fiyatı yükseltmez) · 'exact'/null = reprice doğrudan fiyat (0180). */
  repriceMode: text("reprice_mode"),
  /** 0203: site başına otomatik fiyat {"<channel id>": {price, mode}} (KDV hariç, ek kargo hariç). NULL = eski tek reprice_price tüm sitelerde;
   *  dolu = YALNIZ burada adı geçen sitelere otomatik fiyat uygulanır (reprice_price o zaman yalnız özet: en yüksek site değeri). */
  repriceByChannel: jsonb("reprice_by_channel").$type<Record<string, { price: number; mode: "ceiling" | "exact" }>>(),
  vatRate: numeric("vat_rate", { precision: 6, scale: 2 }),
  saleCurrency: text("sale_currency").notNull().default("TRY"),
  // Stok & Sipariş
  manualStockStartedAt: timestamp("manual_stock_started_at", { withTimezone: true }).notNull().defaultNow(),
  askPriceWhenOutOfStock: boolean("ask_price_when_out_of_stock").notNull().default(false),
  /** Ücretsiz Kargo: sitede bu ürünü içeren sipariş kargosuz (eklenti _vst_free_shipping), feedlerde kargo 0. */
  freeShipping: boolean("free_shipping").notNull().default(false),
  // İçerik (ad/açıklama/meta) sahibi: null = site ayarı, 'pivoxml' | 'pivoseo' — tüm sitelerde geçerli (0152).
  contentOwner: text("content_owner").$type<"pivoxml" | "pivoseo" | null>(),
  stock: integer("stock").notNull().default(0),
  minStock: integer("min_stock"),
  maxStock: integer("max_stock"),
  orderIncrement: integer("order_increment").notNull().default(1),
  unit: text("unit"),
  // Nakliye
  weight: numeric("weight", { precision: 12, scale: 3 }),
  en: numeric("en", { precision: 12, scale: 3 }),
  boy: numeric("boy", { precision: 12, scale: 3 }),
  yukseklik: numeric("yukseklik", { precision: 12, scale: 3 }),
  extraShipping: numeric("extra_shipping", { precision: 12, scale: 2 }),
  // Ürün-bazlı EK tahmini teslimat süresi (gün). Toplam teslimat = tedarikçi avgDeliveryDays + bu değer.
  deliveryDays: integer("delivery_days"),
  // Görseller
  images: jsonb("images").$type<string[]>().notNull().default([]),
  // Videolar (0190): YouTube bağlantısı ya da PivoXML'e yüklenen dosya → siteye `_pm_videos` meta'sı.
  videos: jsonb("videos").$type<MscVideo[]>().notNull().default([]),
  // SEO
  metaTitle: text("meta_title"),
  metaDescription: text("meta_description"),
  metaKeywords: jsonb("meta_keywords").$type<string[]>().notNull().default([]),
  sefUrl: text("sef_url"),
  // Kilitli alanlar (senkron bunları güncellemez)
  lockedFields: jsonb("locked_fields").$type<string[]>().notNull().default([]),
  /** Son "AI ile Doldur" (içerik + SEO) zamanı; null = hiç AI ile doldurulmadı. */
  aiFilledAt: timestamp("ai_filled_at", { withTimezone: true }),
  customValues: jsonb("custom_values").$type<Record<string, string>>().notNull().default({}),
  /** Baskılı ürün kaynağı (0211; "Baskılı Ürün Ekle"). Dolu = baskılı ürün → siparişlerde rozet. Siteye GİTMEZ. */
  printSource: jsonb("print_source").$type<MscPrintSource>(),
  /** Ürün kişiselleştirme alanları (0212; biçim apps/web lib/personalization/schema.ts). Siteye _vst_personalization. */
  personalization: jsonb("personalization").$type<MscPersonalizationConfig>(),
  /** Ürün bazında "Toplu & Kurumsal Sipariş" kartı (0213; biçim apps/web lib/bulkOrder/schema.ts). Siteye _pm_bulk. */
  bulkOrder: jsonb("bulk_order").$type<MscBulkOrderConfig>(),
  // Dönüşüm: adet-paketi teklifi (eklenti _vst_bundle ile aynı şekil; plugin'li sitelere REST ile push).
  bundle: jsonb("bundle").$type<{ enabled: boolean; heading: string; tiers: { qty: number; discType: "pct" | "fixed"; discVal: number; badge: string; gift: number }[] }>(),
  // Çöp kutusu: doluysa ürün silinmiş sayılır (listelerden ve senkrondan hariç). 30 gün sonra worker kalıcı siler.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  // "Siteden Direkt Sil" ile çöpe atıldıysa true → geri alınca sitede (WooCommerce) de yeniden yayınlanır.
  deletedFromSite: boolean("deleted_from_site").notNull().default(false),
  // Hesap ayarı "Otomatik İşleme Alma" ile havuzdan OTOMATİK çevrildiyse true → ayar kapatılınca yalnız bunlar
  // (yayınlanmamışlar) havuza geri döner. propagate BU alana dokunmaz (customValues gibi merge edilmez).
  autoStock: boolean("auto_stock").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("master_stock_cards_tenant_idx").on(t.tenantId),
  sourceUniq: uniqueIndex("master_stock_cards_source_uniq").on(t.tenantId, t.sourceFeedProductId),
}));

// Görsel Stüdyosu geçmişi (migration 0163): ürüne üretilen görseller (standartlaştırma + AI). Galeriden ürüne eklenir.
export const mscStudioImages = pgTable("msc_studio_images", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("standard"),
  sourceUrl: text("source_url"),
  url: text("url").notNull(),
  width: integer("width"), height: integer("height"), bytes: integer("bytes"),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  provider: text("provider"), model: text("model"), costUsd: numeric("cost_usd", { precision: 10, scale: 4 }),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ mscIdx: index("msc_studio_images_msc_idx").on(t.tenantId, t.mscId, t.createdAt) }));
