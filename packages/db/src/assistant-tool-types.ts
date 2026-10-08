/** Tarayıcıdan da import edilebilen, DB bağımlılığı olmayan sözleşme. */
export interface AssistantQuery {
  tool:
    | "overview"
    | "products"
    | "product_detail"
    | "feeds"
    | "sites"
    | "pricing_rules"
    | "sync_status"
    | "catalog_insights"
    | "growth_status"
    | "export_products";
  search?: string;
  productId?: string;
  siteId?: string;
  feedId?: string;
  brand?: string;
  category?: string;
  stockBelow?: number;
  stockAtLeast?: number;
  createdAfter?: string;
  createdBefore?: string;
  sort?: "newest" | "name" | "stock_asc" | "stock_desc";
  groupBy?: "brand" | "category";
  missingMeta?: boolean;
  missingDescription?: boolean;
  publicationStatus?: "published" | "pending" | "removed" | "unpublished";
  /** Ad/kategori/marka bu terimlerden EN AZ BİRİNİ içersin (2–80 karakter, en fazla 40 terim). */
  searchAny?: string[];
  /** Ad/kategori/marka bu terimlerin HİÇBİRİNİ içermesin. */
  excludeAny?: string[];
  /** Yayınlandığı sitelere son gönderilen satış fiyatı (TL) aralığı — yayında olmayan ürün eşleşmez. */
  salePriceBelow?: number;
  salePriceAtLeast?: number;
  /** Ürün kartı ağırlığı (kg); boş ağırlık eşleşmez. */
  weightAtLeast?: number;
  weightBelow?: number;
  /** searchAny ile VEYA: terimlerden birini içeren YA DA ağırlığı bu değer (kg) ve üstü olan ürünler. */
  orWeightAtLeast?: number;
  limit?: number;
}
export interface AssistantSource {
  label: string;
  href: string;
}
export interface AssistantToolResult {
  tool: AssistantQuery["tool"];
  observedAt: string;
  data: unknown;
  sources: AssistantSource[];
}
