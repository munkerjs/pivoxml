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
    | "growth_status";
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
