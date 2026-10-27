// Platform feedleri: platform tanımları + feed başına filtre/kural modeli ve saf değerlendirme motoru.
// İstemci de import eder (sabitler/etiketler) → node bağımlılığı YOK. Göreli import (worker-safe).

export type FeedPlatform = "google" | "meta" | "akakce";
export const FEED_PLATFORMS: readonly { key: FeedPlatform; label: string; file: string; hint: string }[] = [
  { key: "google", label: "Google Merchant Center", file: "google.xml", hint: "RSS 2.0 + g: alanları (Alışveriş reklamları / ücretsiz listelemeler)" },
  { key: "meta", label: "Meta Katalog (Facebook/Instagram)", file: "meta.xml", hint: "Google biçimiyle aynı RSS; Commerce Manager veri akışı olarak eklenir" },
  { key: "akakce", label: "Akakçe", file: "akakce.xml", hint: "Akakçe ürün XML'i (kargo ücreti + teslim süresi + stok adedi)" },
];
export const platformLabel = (p: string) => FEED_PLATFORMS.find((x) => x.key === p)?.label ?? p;
export const platformFile = (p: string) => FEED_PLATFORMS.find((x) => x.key === p)?.file ?? "feed.xml";

// ── Koşul modeli (XML Kuralları ile aynı operatörler) ─────────────────────────
export const FEED_OPERATORS = [
  { key: "eq", label: "Eşittir" }, { key: "neq", label: "Eşit Değil" },
  { key: "contains", label: "İçerir" }, { key: "not_contains", label: "İçermez" },
  { key: "starts_with", label: "İle Başlar" }, { key: "ends_with", label: "İle Biter" },
  { key: "gt", label: "Büyüktür" }, { key: "lt", label: "Küçüktür" }, { key: "gte", label: "Büyük Eşit" }, { key: "lte", label: "Küçük Eşit" },
  { key: "empty", label: "Boş" }, { key: "not_empty", label: "Dolu" },
  { key: "in_list", label: "Listede Var (virgüllü)" }, { key: "not_in_list", label: "Listede Yok (virgüllü)" },
] as const;
export type FeedOperator = (typeof FEED_OPERATORS)[number]["key"];

export const FEED_FIELDS = [
  { key: "title", label: "Ürün adı (feed başlığı)" },
  { key: "sku", label: "SKU / Stok kodu" },
  { key: "gtin", label: "Barkod (GTIN)" },
  { key: "mpn", label: "MPN" },
  { key: "brand", label: "Marka" },
  { key: "category", label: "Kategori (tam yol)" },
  { key: "price", label: "Satış fiyatı (KDV dahil)" },
  { key: "regular_price", label: "Liste fiyatı (KDV dahil)" },
  { key: "discount_percent", label: "İndirim oranı (%)" },
  { key: "stock", label: "Stok adedi" },
  { key: "stock_status", label: "Stok durumu (in_stock / out_of_stock / backorder / preorder)" },
  { key: "on_sale", label: "İndirimde (evet / hayır)" },
  { key: "image_count", label: "Görsel sayısı" },
  { key: "description", label: "Açıklama" },
  { key: "description_length", label: "Açıklama uzunluğu (karakter)" },
  { key: "type", label: "Ürün tipi (simple / variation)" },
  { key: "source", label: "Kaynak (pivoxml / site)" },
  { key: "delivery_days", label: "Teslim süresi (gün)" },
  { key: "order_step", label: "Adet artış miktarı / min. sepet (pivoxml)" },
  { key: "weight", label: "Ağırlık, kg (pivoxml)" },
  { key: "woo_id", label: "Woo ürün ID" },
] as const;
export type FeedField = (typeof FEED_FIELDS)[number]["key"];

export interface FeedCondition { field: FeedField; operator: FeedOperator; value: string }

export const FEED_ACTIONS = [
  { key: "skip", label: "Ürünü Feed'e Ekleme" },
  { key: "set_field", label: "Alana Değer Ata" },
  { key: "prefix_title", label: "Başlığın Başına Ekle" },
  { key: "suffix_title", label: "Başlığın Sonuna Ekle" },
  { key: "replace_title", label: "Başlıkta Metin Değiştir (eski=>yeni)" },
  { key: "price_percent", label: "Fiyatı % Değiştir (+/-)" },
  { key: "price_amount", label: "Fiyata Tutar Ekle / Çıkar (₺)" },
  { key: "price_times_step", label: "Fiyatı Adet Artış Miktarıyla Çarp (paket fiyatı)" },
  { key: "set_stock", label: "Stok Adedini Ayarla" },
  { key: "cap_stock", label: "Stok Adedini Sınırla (en fazla)" },
] as const;
export type FeedActionType = (typeof FEED_ACTIONS)[number]["key"];

/** "Alana Değer Ata" hedefleri. Değerde {ad} {marka} {sku} {kategori} {fiyat} {adet} yer tutucuları kullanılabilir. */
export const FEED_SET_TARGETS = [
  { key: "title", label: "Başlık" }, { key: "description", label: "Açıklama" }, { key: "brand", label: "Marka" },
  { key: "gtin", label: "GTIN" }, { key: "mpn", label: "MPN" }, { key: "condition", label: "Durum (new/refurbished/used)" },
  { key: "availability", label: "Stok durumu (in_stock/out_of_stock/backorder/preorder)" },
  { key: "google_category", label: "Google ürün kategorisi" }, { key: "product_type", label: "Ürün tipi (product_type)" },
  { key: "category", label: "Akakçe kategorisi" }, { key: "delivery_days", label: "Teslim süresi (gün)" },
  { key: "shipping_cost", label: "Kargo ücreti (₺)" },
  { key: "custom_label_0", label: "Özel etiket 0" }, { key: "custom_label_1", label: "Özel etiket 1" },
  { key: "custom_label_2", label: "Özel etiket 2" }, { key: "custom_label_3", label: "Özel etiket 3" },
  { key: "custom_label_4", label: "Özel etiket 4" },
] as const;
export type FeedSetTarget = (typeof FEED_SET_TARGETS)[number]["key"];

export interface FeedRule {
  id: string; name: string; enabled: boolean; logic: "and" | "or"; conditions: FeedCondition[];
  action: { type: FeedActionType; target?: FeedSetTarget; value?: string };
}

/** Hızlı filtreler (hepsi opsiyonel; boş = filtre yok) + gelişmiş koşullar. */
export interface FeedFilters {
  onlyInStock?: boolean; minStock?: number | null; maxStock?: number | null;
  requireImage?: boolean; minImages?: number | null;
  requireGtin?: boolean; requireBrand?: boolean; requireSku?: boolean; requireDescription?: boolean;
  onlyOnSale?: boolean; priceMin?: number | null; priceMax?: number | null;
  categoriesInclude?: string[]; categoriesExclude?: string[];
  brandsInclude?: string[]; brandsExclude?: string[];
  skuInclude?: string[]; skuExclude?: string[];
  source?: "all" | "pivoxml" | "site_only";
  productType?: "all" | "simple" | "variation";
  logic?: "and" | "or"; conditions?: FeedCondition[];
}
export interface FeedSettings {
  brandFallback?: string; googleCategory?: string;
  /** Kargo: eşik ve üstü ücretsiz, altı sabit ücret (Akakçe shipPrice + Google g:shipping). Boş eşik = site eşiği. */
  shippingFreeMin?: number | null; shippingCost?: number | null;
  /** Üründe teslim süresi yoksa kullanılacak gün. */
  defaultDeliveryDays?: number | null;
  /** Stok adedi bilinmeyen (stok yönetimi kapalı) stoktaki ürünlerde yazılacak adet. */
  unknownStockQty?: number | null;
  /** Tüm fiyatlara % ayar (+/-) — ör. platform komisyonu. */
  priceAdjustPercent?: number | null;
  /** Google: adet katı/min adetli üründe fiyat = adet × birim + g:multipack. Varsayılan KAPALI — açmadan önce ürün
   *  sayfası (ve JSON-LD) paket fiyatını/min adedi göstermeli, yoksa Google fiyat uyuşmazlığı verebilir. */
  autoMultipack?: boolean;
  /** Fiyat yuvarlama: yok | tam sayı | ,90 ile bitir. */
  priceRounding?: "none" | "integer" | "x90";
  /** Başlık şablonu: {ad} {marka} {sku} {kategori}. Boş = ürün adı. */
  titleTemplate?: string;
  /** Açıklama kaynağı: uzun (varsayılan) ya da kısa açıklama. */
  descriptionSource?: "long" | "short";
  /** Ürün bağlantılarına eklenecek sorgu (ör. utm_source=google&utm_medium=cpc). */
  linkQuery?: string;
  /** En fazla ürün (boş = sınırsız). */
  maxItems?: number | null;
  /** Siteden değişenleri okuma aralığı (dk). Boş = 120. Site aynası ortaktır → sitenin feedlerinden en sık olanı geçerli. */
  refreshMinutes?: number | null;
}
export const REFRESH_OPTIONS: readonly { v: number; label: string }[] = [
  { v: 15, label: "15 dakikada bir" }, { v: 30, label: "30 dakikada bir" }, { v: 60, label: "Saatte bir" },
  { v: 120, label: "2 saatte bir (varsayılan)" }, { v: 360, label: "6 saatte bir" }, { v: 720, label: "12 saatte bir" }, { v: 1440, label: "Günde bir" },
];
export const DEFAULT_FILTERS: FeedFilters = { requireImage: true, source: "all", productType: "all", logic: "and", conditions: [] };

// ── Değerlendirme ────────────────────────────────────────────────────────────
/** Filtre/kural değerlendirmesi için ürün görünümü (feed'e yazılacak değerler). */
export interface EvalItem {
  title: string; sku: string; gtin: string; mpn: string; brand: string; categories: string[];
  price: number; regularPrice: number; stock: number; stockKnown: boolean; availability: string; onSale: boolean;
  imageCount: number; description: string; type: "simple" | "variation"; source: "pivoxml" | "site"; deliveryDays: number; wooId: number;
  /** pivoxml kartından (yalnız pivoxml'den yayınlanan ürünlerde; diğerlerinde null → sayısal koşul sağlanmaz). */
  orderStep: number | null; weight: number | null;
}
const norm = (s: string) => s.toLocaleLowerCase("tr-TR").trim();
const listOf = (v: string) => v.split(/[,\n]/).map((x) => norm(x)).filter(Boolean);
/** "1.234,56" / "199,90" / "1299.5" → sayı; sayı değilse null (eksik değer sayısal koşulu sağlamaz). */
export function parseNum(v: string): number | null {
  let s = String(v ?? "").trim().replace(/[^0-9.,-]/g, "");
  if (!/[0-9]/.test(s)) return null;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (lc > -1) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function fieldValue(it: EvalItem, f: FeedField): string | number | string[] {
  switch (f) {
    case "title": return it.title; case "sku": return it.sku; case "gtin": return it.gtin; case "mpn": return it.mpn;
    case "brand": return it.brand; case "category": return it.categories;
    case "price": return it.price; case "regular_price": return it.regularPrice;
    case "discount_percent": return it.regularPrice > 0 && it.price < it.regularPrice ? Math.round((1 - it.price / it.regularPrice) * 1000) / 10 : 0;
    case "stock": return it.stock; case "stock_status": return it.availability; case "on_sale": return it.onSale ? "evet" : "hayır";
    case "image_count": return it.imageCount; case "description": return it.description; case "description_length": return [...it.description].length;
    case "type": return it.type; case "source": return it.source; case "delivery_days": return it.deliveryDays; case "woo_id": return it.wooId;
    case "order_step": return it.orderStep ?? ""; case "weight": return it.weight ?? "";
  }
}
const NEGATIVE: FeedOperator[] = ["neq", "not_contains", "not_in_list"];
function testOne(left: string | number, op: FeedOperator, right: string): boolean {
  if (op === "gt" || op === "lt" || op === "gte" || op === "lte") {
    const l = typeof left === "number" ? left : parseNum(left), r = parseNum(right);
    if (l == null || r == null) return false;
    return op === "gt" ? l > r : op === "lt" ? l < r : op === "gte" ? l >= r : l <= r;
  }
  const l = norm(String(left)), r = norm(right);
  switch (op) {
    case "eq": { const ln = parseNum(String(left)), rn = parseNum(right); return typeof left === "number" && rn != null ? ln === rn : l === r; }
    case "neq": { const rn = parseNum(right); return typeof left === "number" && rn != null ? left !== rn : l !== r; }
    case "contains": return !!r && l.includes(r);
    case "not_contains": return !r || !l.includes(r);
    case "starts_with": return !!r && l.startsWith(r);
    case "ends_with": return !!r && l.endsWith(r);
    case "empty": return l === "";
    case "not_empty": return l !== "";
    case "in_list": return listOf(right).includes(l);
    case "not_in_list": return !listOf(right).includes(l);
    default: return false;
  }
}
/** Tek koşul. Kategori gibi çok-değerli alanlarda: olumlu operatör → herhangi biri, olumsuz → hiçbiri. */
export function testCondition(it: EvalItem, c: FeedCondition): boolean {
  const v = fieldValue(it, c.field);
  if (Array.isArray(v)) {
    if (c.operator === "empty") return v.length === 0;
    if (c.operator === "not_empty") return v.length > 0;
    if (NEGATIVE.includes(c.operator)) return v.every((x) => testOne(x, c.operator, c.value));
    return v.some((x) => testOne(x, c.operator, c.value));
  }
  return testOne(v, c.operator, c.value);
}
/** Koşul listesi: boş liste = her ürün eşleşir. */
export function matches(it: EvalItem, conds: FeedCondition[] | undefined, logic: "and" | "or" = "and"): boolean {
  const list = (conds ?? []).filter((c) => c && c.field && c.operator);
  if (!list.length) return true;
  return logic === "or" ? list.some((c) => testCondition(it, c)) : list.every((c) => testCondition(it, c));
}

export const FILTER_REASONS: Record<string, string> = {
  not_published: "Sitede yayında değil", not_purchasable: "Satın alınamaz", hidden: "Katalogda gizli", no_price: "Fiyatı yok",
  no_image: "Görseli yok", f_stock: "Stok filtresi", f_images: "Görsel sayısı filtresi", f_gtin: "Barkodu yok", f_brand: "Markası yok",
  f_sku: "SKU filtresi", f_description: "Açıklaması yok", f_sale: "İndirimde değil", f_price: "Fiyat aralığı dışında",
  f_category: "Kategori filtresi", f_brand_list: "Marka filtresi", f_source: "Kaynak filtresi", f_type: "Ürün tipi filtresi",
  f_conditions: "Özel koşullar", rule_skip: "Kural ile atlandı", max_items: "Ürün sınırı aşıldı", ask_price: "Stokta yok + Fiyat Sorunuz (sayfada fiyat yok — Merchant)",
};
const anyIn = (values: string[], list: string[]) => { const l = list.map(norm).filter(Boolean); return values.some((v) => { const n = norm(v); return l.some((x) => n === x || n.startsWith(x + " >")); }); };
/** Hızlı filtreler + özel koşullar. Geçerse null, geçmezse atlama nedeni. */
export function filterReason(it: EvalItem, f: FeedFilters): string | null {
  const inStock = it.availability === "in_stock" || it.availability === "backorder" || it.availability === "preorder";
  if (f.onlyInStock && !inStock) return "f_stock";
  if (f.minStock != null && !(inStock && it.stock >= f.minStock)) return "f_stock";
  if (f.maxStock != null && it.stock > f.maxStock) return "f_stock";
  if ((f.requireImage ?? true) && it.imageCount < 1) return "no_image";
  if (f.minImages != null && it.imageCount < f.minImages) return "f_images";
  if (f.requireGtin && !it.gtin) return "f_gtin";
  if (f.requireBrand && !it.brand) return "f_brand";
  if (f.requireSku && !it.sku) return "f_sku";
  if (f.requireDescription && !it.description.trim()) return "f_description";
  if (f.onlyOnSale && !(it.onSale && it.price < it.regularPrice)) return "f_sale";
  if (f.priceMin != null && it.price < f.priceMin) return "f_price";
  if (f.priceMax != null && it.price > f.priceMax) return "f_price";
  if (f.categoriesInclude?.length && !anyIn(it.categories, f.categoriesInclude)) return "f_category";
  if (f.categoriesExclude?.length && anyIn(it.categories, f.categoriesExclude)) return "f_category";
  if (f.brandsInclude?.length && !f.brandsInclude.map(norm).includes(norm(it.brand))) return "f_brand_list";
  if (f.brandsExclude?.length && f.brandsExclude.map(norm).includes(norm(it.brand))) return "f_brand_list";
  if (f.skuInclude?.length && !f.skuInclude.map(norm).includes(norm(it.sku))) return "f_sku";
  if (f.skuExclude?.length && f.skuExclude.map(norm).includes(norm(it.sku))) return "f_sku";
  if (f.source === "pivoxml" && it.source !== "pivoxml") return "f_source";
  if (f.source === "site_only" && it.source !== "site") return "f_source";
  if (f.productType === "simple" && it.type !== "simple") return "f_type";
  if (f.productType === "variation" && it.type !== "variation") return "f_type";
  if (!matches(it, f.conditions, f.logic ?? "and")) return "f_conditions";
  return null;
}

/** Şablon: {ad} {marka} {sku} {kategori} {fiyat} {adet}. */
export function fillTemplate(tpl: string, it: EvalItem, baseName: string): string {
  const cat = it.categories[0] ?? "";
  return tpl.replace(/\{(ad|marka|sku|kategori|fiyat|adet)\}/gi, (_, k: string) => {
    switch (k.toLowerCase()) {
      case "ad": return baseName; case "marka": return it.brand; case "sku": return it.sku; case "adet": return String(it.orderStep ?? 1);
      case "kategori": return cat.split(" > ").pop() ?? ""; default: return it.price.toFixed(2);
    }
  }).replace(/\s+/g, " ").trim();
}
export function roundPrice(n: number, mode: FeedSettings["priceRounding"]): number {
  if (mode === "integer") return Math.round(n);
  if (mode === "x90") return Math.max(0.9, Math.round((Math.ceil(n - 0.9 - 1e-9) + 0.9) * 100) / 100); // 123,45 → 123,90; 123,95 → 124,90
  return Math.round(n * 100) / 100;
}

/** Ayar doğrulama/temizleme (sunucu tarafı; istemciden gelen JSON'a güvenme). */
const numOr = (v: unknown): number | null => (v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const strList = (v: unknown, max = 500): string[] => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\n,]/) : []).map((x) => String(x).trim()).filter(Boolean).slice(0, max);
const OPS = new Set<string>(FEED_OPERATORS.map((o) => o.key)), FIELDS = new Set<string>(FEED_FIELDS.map((o) => o.key));
const ACTS = new Set<string>(FEED_ACTIONS.map((o) => o.key)), TARGETS = new Set<string>(FEED_SET_TARGETS.map((o) => o.key));
const cleanConds = (v: unknown): FeedCondition[] => (Array.isArray(v) ? v : []).slice(0, 50)
  .filter((c) => c && FIELDS.has(c.field) && OPS.has(c.operator)).map((c) => ({ field: c.field, operator: c.operator, value: String(c.value ?? "").slice(0, 2000) }));
export function sanitizeFilters(v: Partial<FeedFilters> | null | undefined): FeedFilters {
  const f = v ?? {};
  return {
    onlyInStock: !!f.onlyInStock, minStock: numOr(f.minStock), maxStock: numOr(f.maxStock),
    requireImage: f.requireImage !== false, minImages: numOr(f.minImages),
    requireGtin: !!f.requireGtin, requireBrand: !!f.requireBrand, requireSku: !!f.requireSku, requireDescription: !!f.requireDescription,
    onlyOnSale: !!f.onlyOnSale, priceMin: numOr(f.priceMin), priceMax: numOr(f.priceMax),
    categoriesInclude: strList(f.categoriesInclude), categoriesExclude: strList(f.categoriesExclude),
    brandsInclude: strList(f.brandsInclude), brandsExclude: strList(f.brandsExclude),
    skuInclude: strList(f.skuInclude, 20000), skuExclude: strList(f.skuExclude, 20000),
    source: f.source === "pivoxml" || f.source === "site_only" ? f.source : "all",
    productType: f.productType === "simple" || f.productType === "variation" ? f.productType : "all",
    logic: f.logic === "or" ? "or" : "and", conditions: cleanConds(f.conditions),
  };
}
export function sanitizeRules(v: unknown): FeedRule[] {
  return (Array.isArray(v) ? v : []).slice(0, 100).filter((r) => r && r.action && ACTS.has(r.action.type)).map((r, i) => ({
    id: String(r.id || `r${i}`).slice(0, 40), name: String(r.name ?? "").trim().slice(0, 120) || `Kural ${i + 1}`, enabled: r.enabled !== false,
    logic: r.logic === "or" ? "or" : "and", conditions: cleanConds(r.conditions),
    action: { type: r.action.type, ...(r.action.type === "set_field" && TARGETS.has(r.action.target) ? { target: r.action.target } : {}), value: String(r.action.value ?? "").slice(0, 5000) },
  }));
}
export function sanitizeSettings(v: Partial<FeedSettings> | null | undefined): FeedSettings {
  const s = v ?? {};
  const pos = (x: unknown) => { const n = numOr(x); return n != null && n >= 0 ? n : null; };
  return {
    brandFallback: String(s.brandFallback ?? "").trim().slice(0, 120), googleCategory: String(s.googleCategory ?? "").trim().slice(0, 300),
    shippingFreeMin: pos(s.shippingFreeMin), shippingCost: pos(s.shippingCost), defaultDeliveryDays: pos(s.defaultDeliveryDays),
    unknownStockQty: pos(s.unknownStockQty), priceAdjustPercent: (() => { const n = numOr(s.priceAdjustPercent); return n != null && n > -90 && n < 1000 ? n : null; })(),
    priceRounding: s.priceRounding === "integer" || s.priceRounding === "x90" ? s.priceRounding : "none",
    autoMultipack: s.autoMultipack === true,
    titleTemplate: String(s.titleTemplate ?? "").trim().slice(0, 300), descriptionSource: s.descriptionSource === "short" ? "short" : "long",
    linkQuery: String(s.linkQuery ?? "").trim().replace(/^[?&]+/, "").slice(0, 500), maxItems: (() => { const n = pos(s.maxItems); return n ? Math.floor(n) : null; })(),
    refreshMinutes: REFRESH_OPTIONS.some((o) => o.v === Number(s.refreshMinutes)) ? Number(s.refreshMinutes) : null,
  };
}
