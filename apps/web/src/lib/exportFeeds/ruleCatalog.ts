// Dışa Aktar katalogları (CLIENT-güvenli — @velocity/db import ETMEZ). Motor tarafındaki
// EXPORT_RULE_FIELDS/OPS (packages/db/src/export-feeds.ts) ile birebir aynı tutulmalı.

/** XML alanlarına eşlenebilir sistem parametreleri. */
export const EXPORT_SOURCES: { key: string; label: string }[] = [
  { key: "name", label: "Ürün Adı" },
  { key: "sku", label: "Stok Kodu (SKU)" },
  { key: "barcode", label: "Barkod" },
  { key: "modelNo", label: "Model No" },
  { key: "brand", label: "Marka" },
  { key: "category", label: "Kategori" },
  { key: "price", label: "Satış Fiyatı (KDV dahil, marjlı)" },
  { key: "priceExVat", label: "Satış Fiyatı (KDV hariç, marjlı)" },
  { key: "currency", label: "Para Birimi" },
  { key: "vatRate", label: "KDV Oranı" },
  { key: "stock", label: "Stok" },
  { key: "unit", label: "Stok Birimi" },
  { key: "minStock", label: "Min. Sipariş" },
  { key: "shortDescription", label: "Kısa Açıklama" },
  { key: "longDescription", label: "Uzun Açıklama" },
  { key: "images", label: "Görseller (<image> alt etiketleri)" },
  { key: "weight", label: "Desi/Ağırlık" },
  { key: "extraShipping", label: "Ek Kargo Ücreti" },
  { key: "sefUrl", label: "SEF URL" },
];

export interface ExportFieldLite { tag: string; source: string; adjustType?: "discount" | "markup"; adjustPct?: number }
export const DEFAULT_EXPORT_FIELDS: ExportFieldLite[] = [
  { tag: "name", source: "name" },
  { tag: "sku", source: "sku" },
  { tag: "barcode", source: "barcode" },
  { tag: "brand", source: "brand" },
  { tag: "category", source: "category" },
  { tag: "price", source: "price" },
  { tag: "currency", source: "currency" },
  { tag: "vat", source: "vatRate" },
  { tag: "stock", source: "stock" },
  { tag: "description", source: "longDescription" },
  { tag: "images", source: "images" },
];

export interface RuleFieldMeta { key: string; label: string; type: "text" | "number" | "bool" }
export interface RuleOpMeta { key: string; label: string; types: ("text" | "number" | "bool")[] }

export const EXPORT_RULE_FIELDS: RuleFieldMeta[] = [
  { key: "category", label: "Kategori", type: "text" },
  { key: "brand", label: "Marka", type: "text" },
  { key: "name", label: "Ürün Adı", type: "text" },
  { key: "sku", label: "Stok Kodu (SKU)", type: "text" },
  { key: "barcode", label: "Barkod", type: "text" },
  { key: "stock", label: "Stok", type: "number" },
  { key: "listPrice", label: "Liste Fiyatı", type: "number" },
  { key: "published", label: "Yayın Durumu", type: "bool" },
];

export const EXPORT_RULE_OPS: RuleOpMeta[] = [
  { key: "eq", label: "eşittir", types: ["text", "number", "bool"] },
  { key: "ne", label: "eşit değildir", types: ["text", "number"] },
  { key: "contains", label: "içerir", types: ["text"] },
  { key: "not_contains", label: "içermez", types: ["text"] },
  { key: "starts_with", label: "ile başlar", types: ["text"] },
  { key: "in_list", label: "listede (virgülle)", types: ["text"] },
  { key: "not_in_list", label: "listede değil", types: ["text"] },
  { key: "gt", label: "büyüktür", types: ["number"] },
  { key: "gte", label: "büyük-eşittir", types: ["number"] },
  { key: "lt", label: "küçüktür", types: ["number"] },
  { key: "lte", label: "küçük-eşittir", types: ["number"] },
  { key: "not_empty", label: "boş değil", types: ["text"] },
  { key: "empty", label: "boş", types: ["text"] },
];
