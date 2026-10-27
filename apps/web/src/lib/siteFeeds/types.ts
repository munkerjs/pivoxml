// Site feed türleri (saf; DB ve web paylaşır).
export interface SiteProductRow {
  wooId: number; parentId: number | null; kind: "simple" | "variable" | "variation" | "other";
  status: string; visible: boolean; purchasable: boolean;
  sku: string | null; gtin: string | null; mpn: string | null; brand: string | null;
  name: string; variantSuffix: string | null; description: string | null; shortDescription: string | null;
  link: string | null; image: string | null; gallery: string[];
  regularPrice: number | null; salePrice: number | null; onSale: boolean; taxClass: string;
  stockStatus: string | null; stockQuantity: number | null;
  categoryPaths: string[]; firstCategory: string | null;
  deliveryDays: number | null; preorder: boolean; condition: string | null;
  modifiedAt: string | null;
}
export interface SiteFeedConfig {
  siteName: string; siteUrl: string;
  pricesTaxInclusive: boolean;
  /** Woo vergi sınıfı → oran (%); "" = standart. Fiyatlar KDV hariç girilmişse feed'e KDV eklenir. */
  taxRates: Record<string, number>;
  /** Sitenin ücretsiz kargo eşiği (feed ayarında eşik yoksa kullanılır; 0 = yok). */
  siteFreeShippingMin: number;
  /** Sitenin eşik altı kargo ücreti (feed ayarında kargo ücreti yoksa kullanılır; yoksa null). */
  siteShippingCost?: number | null;
  currency: string;
}
/** pivoxml kartından tamamlama (site boşsa): woo id → marka/GTIN. */
export type Enrichment = Map<number, { brand: string | null; gtin: string | null; orderStep?: number | null; weight?: number | null; freeShipping?: boolean; askPrice?: boolean }>;
