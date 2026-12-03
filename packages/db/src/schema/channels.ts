import { sql } from "drizzle-orm";
import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

// Pazaryerleri de kanal'dır (trendyol; ileride hepsiburada/amazon/n11 buraya eklenir —
// adaptörü apps/web/src/lib/marketplace/registry.ts'e kaydetmek yeter).
export const channelType = pgEnum("channel_type", ["woocommerce", "smartstore", "trendyol", "hepsiburada", "n11"]);
export const channelAuthMethod = pgEnum("channel_auth_method", ["rest_api", "app_password"]);
// SmartStore'da ürünü hangi alanla eşleştirelim: SKU ya da ManufacturerPartNumber (Web Servis Numarası).
export const smartMatchField = pgEnum("smart_match_field", ["sku", "mpn"]);

/** Satış sitesi (kanal). WooCommerce (REST/App Password) veya SmartStore (OData + public/secret key). */
export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: channelType("type").notNull().default("woocommerce"),
  // Site türü (0188): "store" = e-ticaret (ana sistem) | "affiliate" = yalnız Affiliate Marketing'de görünür.
  purpose: text("purpose").$type<"store" | "affiliate">().notNull().default("store"),
  storeUrl: text("store_url").notNull().default(""),
  authMethod: channelAuthMethod("auth_method").notNull().default("app_password"),
  // REST API / SmartStore public+secret: consumerKey=publicKey, consumerSecretEnc=secretKey
  consumerKey: text("consumer_key"),
  consumerSecretEnc: text("consumer_secret_enc"),
  // Application Password yöntemi
  username: text("username"),
  appPasswordEnc: text("app_password_enc"),
  // Pazaryeri (Trendyol vb.): satıcı/cari ID + stage (test) ortamı anahtarı.
  sellerId: text("seller_id"),
  testMode: boolean("test_mode").notNull().default(false),
  // SmartStore: mağaza fiyatları KDV dahil mi yayınlanıyor?
  pricesTaxInclusive: boolean("prices_tax_inclusive").notNull().default(false),
  // SmartStore ürün eşleştirme alanı: "sku" (varsayılan) veya "mpn" (ManufacturerPartNumber / Web Servis No).
  smartMatchField: smartMatchField("smart_match_field").notNull().default("sku"),
  // Per-kanal izin/ayar deposu. Örn. { orders: { enabled: true } }. İleride seo/acf da buraya.
  settings: jsonb("settings").$type<{ orders?: { enabled?: boolean }; webhookSecret?: string }>().notNull().default({}),
  status: boolean("status").notNull().default(true),
  lastConnectedAt: timestamp("last_connected_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("channels_tenant_idx").on(t.tenantId),
}));

export const publicationStatus = pgEnum("publication_status", ["draft", "published", "removed"]);

/** Bir MSC'nin bir siteye (kanal) yayınlanma ayarları + sonucu. Ürün başına birden çok site. */
export const mscPublications = pgTable("msc_publications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  wooProductId: integer("woo_product_id"),
  /** 0209: varyasyon yayınında ana (type=variable) ürün id; woo_product_id = varyasyon id. NULL = basit ürün. */
  wooParentId: integer("woo_parent_id"),
  taxClass: text("tax_class"),            // "", "reduced-rate", "zero-rate"
  brandId: integer("brand_id"),
  brandName: text("brand_name"),
  categoryId: integer("category_id"),
  categoryName: text("category_name"),
  // SmartStore: hedef mağaza SKU'su (müşteri elle açmış olabilir → hep bu SKU güncellenir) + birim/vergi
  externalSku: text("external_sku"),
  quantityUnitId: integer("quantity_unit_id"),
  taxCategoryId: integer("tax_category_id"),
  // Bu sitede güncellenecek alanlar (null = hepsi). Örn. ["price","stock"].
  updateFields: jsonb("update_fields").$type<string[]>(),
  manualStock: integer("manual_stock").notNull().default(0),
  manualStockStartedAt: timestamp("manual_stock_started_at", { withTimezone: true }).notNull().defaultNow(),
  manualStockExhaustedAt: timestamp("manual_stock_exhausted_at", { withTimezone: true }),
  featured: boolean("featured").notNull().default(false),
  saleEnabled: boolean("sale_enabled").notNull().default(false),
  salePercent: numeric("sale_percent", { precision: 6, scale: 2 }),
  saleFrom: timestamp("sale_from", { withTimezone: true }),
  saleTo: timestamp("sale_to", { withTimezone: true }),
  // Pazaryeri yayını: kategori nitelikleri (Trendyol attributes payload'ı), son batch id, kargo firması.
  mpAttributes: jsonb("mp_attributes").$type<{ attributeId: number; attributeValueId?: number; customAttributeValue?: string }[]>(),
  mpBatchId: text("mp_batch_id"),
  // Son pazaryeri batch'inin gönderim zamanı → worker reconcile'da YAŞ sınırı: durumu (done/failed) çok uzun
  // (>45 dk) çözülemeyen batch (ör. sağlayıcı sorgu ucu id'yi tanımıyor) izlemeden düşürülür (sızıntı önlenir).
  mpBatchAt: timestamp("mp_batch_at", { withTimezone: true }),
  cargoCompanyId: integer("cargo_company_id"),
  mpShipmentTemplate: text("mp_shipment_template"), // n11: satıcı panelindeki teslimat şablonu ADI (kargo id yerine)
  mpMaxStock: integer("mp_max_stock"), // pazaryerine gönderilecek maksimum stok (Trendyol 20000 limiti; null=sınırsız→hard cap)
  mpAutoPrice: numeric("mp_auto_price", { precision: 12, scale: 2 }), // 0204: buybox'a göre otomatik fiyat (KDV dahil); NULL = normal fiyat
  mpAutoPriceAt: timestamp("mp_auto_price_at", { withTimezone: true }),
  mpAutoNote: text("mp_auto_note"),
  mpMarkupPct: numeric("mp_markup_pct", { precision: 6, scale: 2 }), // pazaryerine özel kâr marjı %: satış fiyatı = kart fiyatı × (1+%)
  status: publicationStatus("status").notNull().default("draft"),
  mediaIds: jsonb("media_ids").$type<number[]>().notNull().default([]),
  /** Bu yayına son gönderilen video listesinin özeti (0190) — değişmedikçe videolar yeniden gönderilmez. */
  videosHash: text("videos_hash"),
  // Siteye SON gönderilen fiyat/stok. Otomatik senkron aynıysa push ETMEZ (siteyi dövmez, cap'e takılmaz).
  lastSyncedPrice: numeric("last_synced_price", { precision: 12, scale: 2 }),
  lastSyncedStock: integer("last_synced_stock"),
  /** Verisi değişti, siteye yazılması bekleniyor. last_synced'i SİLMEZ (dedup korunur);
   *  temizleme CAS'lidir (okunan değer hâlâ aynıysa) → drain/feed yarışında yeni işaret kaybolmaz. */
  pendingAt: timestamp("pending_at", { withTimezone: true }),
  /** Bekleyen İÇERİK alanları (name/shortDescription/.../images — updateFields anahtarları).
   *  Kilitsiz içerik XML'de değişince dolar; hızlı senkron bu alanları fiyat/stok PUT'una ekler. */
  pendingFields: jsonb("pending_fields").$type<string[]>(),
  /** Ardışık başarısız yazım sayısı → üstel geri çekilme (5dk × 2^n, tavan ~5sa). Başarıda sıfırlanır. */
  syncAttempts: integer("sync_attempts").notNull().default(0),
  lastSyncAttemptAt: timestamp("last_sync_attempt_at", { withTimezone: true }),
  lastPublishedAt: timestamp("last_published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("msc_publications_msc_idx").on(t.mscId),
  uniq: uniqueIndex("msc_publications_msc_channel_uniq").on(t.mscId, t.channelId),
  // Kanal-bazlı listeler/adopt sorguları (where channel_id = X) seq scan yapmasın (migration 0125).
  tenantChannelIdx: index("msc_publications_tenant_channel_idx").on(t.tenantId, t.channelId),
  // SEO sayfa ↔ yayın eşleşmesi (0215).
  channelWooPubIdx: index("msc_publications_channel_woo_pub_idx").on(t.channelId, t.wooProductId).where(sql`status = 'published'`),
}));
