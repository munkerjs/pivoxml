export const SUPPLIER_REFRESH_FIELDS = [
  { key: "price", label: "Tedarikçi fiyatı", group: "Fiyat ve stok" },
  { key: "stock", label: "Stok", group: "Fiyat ve stok" },
  { key: "discounts", label: "İskontolar", group: "Fiyat ve stok" },
  { key: "name", label: "Ürün adı", group: "Ürün bilgileri" },
  { key: "sku", label: "Stok kodu", group: "Ürün bilgileri" },
  { key: "barcode", label: "Barkod", group: "Ürün bilgileri" },
  { key: "modelNo", label: "Model no", group: "Ürün bilgileri" },
  { key: "brand", label: "Marka", group: "Ürün bilgileri" },
  { key: "category", label: "Kategori", group: "Ürün bilgileri" },
  { key: "shortDescription", label: "Kısa açıklama", group: "Açıklama ve SEO" },
  { key: "longDescription", label: "Uzun açıklama", group: "Açıklama ve SEO" },
  { key: "metaTitle", label: "Meta başlığı", group: "Açıklama ve SEO" },
  { key: "metaDescription", label: "Meta açıklaması", group: "Açıklama ve SEO" },
  { key: "sefUrl", label: "SEF URL", group: "Açıklama ve SEO" },
  { key: "weight", label: "Ağırlık", group: "Diğer" },
  { key: "dimensions", label: "Ölçüler (en/boy/yükseklik)", group: "Diğer" },
  { key: "unit", label: "Miktar birimi", group: "Diğer" },
  { key: "images", label: "Görseller", group: "Diğer" },
  { key: "customValues", label: "Özel alanlar", group: "Diğer" },
] as const;

export type SupplierRefreshField = (typeof SUPPLIER_REFRESH_FIELDS)[number]["key"];
const PUBLISH_FIELDS_BY_PLATFORM: Record<string, Set<string>> = {
  woocommerce: new Set(["price", "stock", "name", "shortDescription", "longDescription", "metaTitle", "metaDescription", "weight", "dimensions", "images", "brand", "category", "customValues"]),
  smartstore: new Set(["price", "stock", "name", "shortDescription", "longDescription", "metaTitle", "metaDescription", "weight", "images", "barcode", "modelNo", "unit"]),
  trendyol: new Set(["price", "stock"]),
  hepsiburada: new Set(["price", "stock"]),
  n11: new Set(["price", "stock"]),
};

export function normalizeSupplierRefreshFields(fields?: readonly string[] | null): SupplierRefreshField[] {
  const allowed = new Set<string>(SUPPLIER_REFRESH_FIELDS.map((field) => field.key));
  if (fields == null) return SUPPLIER_REFRESH_FIELDS.map((field) => field.key);
  const selected = new Set(fields.filter((field) => allowed.has(field)));
  return SUPPLIER_REFRESH_FIELDS.map((field) => field.key).filter((field) => selected.has(field));
}

export function supplierFieldsForPublish(fields: readonly string[], platform: string): string[] {
  const publishable = PUBLISH_FIELDS_BY_PLATFORM[platform];
  if (!publishable) return [];
  const result = normalizeSupplierRefreshFields(fields).filter((field) => publishable.has(field));
  if (fields.includes("discounts") && !result.includes("price")) result.push("price");
  return result;
}
