// Paket kataloğu: sistemdeki tüm özellikler (modüller) + sınırlar (limitler).
// Modül anahtarları KALICIDIR (gating bunlara bağlı) — yeniden adlandırma yerine yeni ekle.

export const MODULE_GROUPS = [
  { key: "feed", label: "Besleme" },
  { key: "product", label: "Ürün" },
  { key: "sales", label: "Satış" },
  { key: "pricing", label: "Fiyat" },
  { key: "marketing", label: "Pazarlama & AI" },
  { key: "affiliate", label: "Affiliate Marketing" },
] as const;

export const MODULES = [
  // Besleme
  { key: "suppliers", label: "Tedarikçiler", group: "feed" },
  { key: "imports", label: "Feed İçe Aktarma", group: "feed" },
  { key: "rules", label: "Dönüşüm Kuralları", group: "feed" },
  { key: "matching", label: "Eşleştirme", group: "feed" },
  { key: "manual_trigger", label: "Manuel Tetikle", group: "feed" },
  // NOT: Tedarikçi/Dükkân Portalı artık pakete DEĞİL, müşteriye özel üyelik olarak atanır
  // (tenants.supplier_portal_enabled + supplier_shop_limit). Bkz. getTenantPortalAccess.
  // Ürün
  { key: "products", label: "Ürün Havuzu", group: "product" },
  { key: "msc", label: "Satış Kartları (MSC)", group: "product" },
  { key: "custom_fields", label: "Özel Alanlar", group: "product" },
  { key: "product_analysis", label: "AI Ürün Analizi", group: "product" },
  // Satış
  { key: "channels", label: "Siteler (WooCommerce)", group: "sales" },
  { key: "publishing", label: "Siteye Yayınlama", group: "sales" },
  { key: "orders", label: "Siparişler", group: "sales" },
  { key: "taxonomy", label: "Woo Taksonomi Yönetimi", group: "sales" },
  { key: "shipping", label: "Kargo / Desi", group: "sales" },
  // Fiyat
  { key: "pricing_rules", label: "Fiyatlandırma Kuralları", group: "pricing" },
  { key: "competitor_tracking", label: "Rakip Fiyat Takibi", group: "pricing" },
  { key: "repricing", label: "Otomatik Repricing", group: "pricing" },
  // Pazarlama & AI
  { key: "blog", label: "Blog & AI İçerik", group: "marketing" },
  { key: "ai_visibility", label: "AI Görünürlük", group: "marketing" },
  { key: "seo", label: "SEO / IndexNow", group: "marketing" },
  { key: "ai_integrations", label: "AI Entegrasyonları", group: "marketing" },
  // Affiliate
  { key: "affiliate", label: "Affiliate Marketing", group: "affiliate" },
] as const;

export const LIMITS = [
  { key: "maxSuppliers", label: "Maks. Tedarikçi" },
  // maxSupplierShops kaldırıldı — Dükkân limiti artık üyelik (tenants.supplier_shop_limit) ile yönetilir.
  { key: "maxFeeds", label: "Maks. Feed" },
  { key: "maxProducts", label: "Maks. Havuz Ürünü" },
  { key: "maxMscCards", label: "Maks. Satış Kartı" },
  { key: "maxChannels", label: "Maks. Kanal (Site)" },
  { key: "maxImportsPerDay", label: "Günlük Maks. İçe Aktarma" },
  { key: "maxUsers", label: "Maks. Kullanıcı" },
  { key: "maxCompetitorProducts", label: "Maks. Rakip Takip Ürünü" },
  { key: "maxBlogPostsPerMonth", label: "Aylık Maks. Blog Yazısı" },
  { key: "maxAiVisibilityTargets", label: "Maks. AI Görünürlük Sitesi" },
  { key: "maxAiRequestsPerMonth", label: "Aylık AI İstek Kotası" },
] as const;

export type ModuleGroupKey = (typeof MODULE_GROUPS)[number]["key"];
export type ModuleKey = (typeof MODULES)[number]["key"];
export type LimitKey = (typeof LIMITS)[number]["key"];
export type PackageLimits = Partial<Record<LimitKey, number | null>>;
