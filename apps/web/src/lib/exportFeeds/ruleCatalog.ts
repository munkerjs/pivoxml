// Ürün dahil etme kuralları için alan + operatör kataloğu (CLIENT-güvenli — @velocity/db import ETMEZ).
// Motor tarafındaki EXPORT_RULE_FIELDS/OPS ile birebir aynı tutulmalı (packages/db/src/export-feeds.ts).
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
