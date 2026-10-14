// WooCommerce REST ürün/varyasyon JSON'u → site_products satırı (saf). Kurallar eklentideki VST_Merchant ile aynı.
import { clamp, decodeEntities, stripHtml } from "./xml";
import type { SiteProductRow } from "./types";

type Meta = { key?: string; value?: unknown }[];
export interface WooJson {
  id: number; parent_id?: number; type?: string; status?: string; catalog_visibility?: string; purchasable?: boolean;
  sku?: string; global_unique_id?: string; name?: string; description?: string; short_description?: string; permalink?: string;
  images?: { src?: string }[]; image?: { src?: string } | null;
  regular_price?: string; sale_price?: string; price?: string; on_sale?: boolean; tax_class?: string;
  stock_status?: string; stock_quantity?: number | null;
  categories?: { id: number; name?: string }[]; brands?: { name?: string }[];
  attributes?: { name?: string; option?: string; options?: string[] }[];
  meta_data?: Meta; date_modified_gmt?: string;
}
/** Kategori ağacı: id → "Üst > Alt" yolu. */
export type CategoryPaths = Map<number, string>;

const MAX_DESCRIPTION = 5000;
const metaVal = (meta: Meta | undefined, keys: string[]): string => {
  for (const k of keys) {
    const m = meta?.find((x) => x.key === k);
    if (m && (typeof m.value === "string" || typeof m.value === "number") && String(m.value).trim()) return String(m.value).trim();
  }
  return "";
};
const num = (v: string | undefined | null) => {
  const n = v == null || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** GTIN: Woo 9.2+ global_unique_id, sonra yaygın meta anahtarları; yalnız 8/12/13/14 hane geçerli. */
export function wooGtin(j: WooJson): string | null {
  const raw = (j.global_unique_id ?? "").trim() || metaVal(j.meta_data, ["_wc_gtin", "_global_unique_id", "hwp_var_gtin", "_vst_gtin", "gtin", "_gtin", "barcode", "_barcode"]);
  return validGtin(raw);
}
export function validGtin(raw: string | null | undefined): string | null {
  const d = String(raw ?? "").replace(/[^0-9]/g, "");
  return [8, 12, 13, 14].includes(d.length) ? d : null;
}
/** Marka: Woo marka taksonomisi → "marka/brand" niteliği → _vst_brand/_brand meta. */
export function wooBrand(j: WooJson): string | null {
  const b = j.brands?.find((x) => x.name?.trim())?.name?.trim();
  if (b) return decodeEntities(b);
  const attr = j.attributes?.find((a) => /^(marka|brand)$/i.test((a.name ?? "").trim()));
  const v = attr?.options?.[0] ?? attr?.option;
  if (v && v.trim()) return decodeEntities(v.split(",")[0].trim());
  return metaVal(j.meta_data, ["_vst_brand", "_brand"]) || null;
}

export function wooToRow(j: WooJson, cats: CategoryPaths, kindOverride?: SiteProductRow["kind"]): SiteProductRow {
  const kind: SiteProductRow["kind"] = kindOverride ?? (j.type === "simple" ? "simple" : j.type === "variable" ? "variable" : j.type === "variation" ? "variation" : "other");
  const imgs = (j.images ?? []).map((i) => i.src ?? "").filter(Boolean);
  const image = kind === "variation" ? j.image?.src || null : imgs[0] ?? null;
  const delivery = parseInt(metaVal(j.meta_data, ["_vt_delivery_days"]), 10);
  // Woo adları HTML varlığıyla döner ("A &amp; B") → düz metne çevrilir (Akakçe CDATA'da "&amp;" görünmesin).
  const paths = [...new Set((j.categories ?? []).map((c) => decodeEntities(cats.get(c.id) ?? c.name ?? "")).filter(Boolean))].slice(0, 5);
  return {
    wooId: j.id, parentId: kind === "variation" ? j.parent_id ?? null : null, kind,
    status: j.status ?? "publish", visible: j.catalog_visibility !== "hidden", purchasable: j.purchasable !== false,
    sku: (j.sku ?? "").trim() || null, gtin: wooGtin(j),
    mpn: metaVal(j.meta_data, ["_vst_mpn", "_mpn", "mpn", "_manufacturer_part_number"]) || null,
    brand: wooBrand(j),
    name: decodeEntities(j.name ?? "").trim(),
    variantSuffix: kind === "variation" ? (j.attributes ?? []).map((a) => decodeEntities(a.option ?? "")).filter(Boolean).join(", ") || null : null,
    description: clamp(stripHtml(j.description), MAX_DESCRIPTION) || null,
    shortDescription: clamp(stripHtml(j.short_description), MAX_DESCRIPTION) || null,
    link: j.permalink ?? null, image, gallery: kind === "variation" ? [] : imgs.slice(1),
    regularPrice: num(j.regular_price), salePrice: num(j.sale_price), onSale: !!j.on_sale,
    taxClass: j.tax_class ?? "",
    stockStatus: j.stock_status ?? null, stockQuantity: typeof j.stock_quantity === "number" ? j.stock_quantity : null,
    categoryPaths: paths, firstCategory: j.categories?.[0]?.name ? decodeEntities(j.categories[0].name) : null,
    deliveryDays: Number.isFinite(delivery) ? delivery : null,
    preorder: metaVal(j.meta_data, ["_vst_preorder"]) === "yes",
    condition: metaVal(j.meta_data, ["_vst_condition"]) || null,
    modifiedAt: j.date_modified_gmt ? new Date(j.date_modified_gmt.endsWith("Z") ? j.date_modified_gmt : j.date_modified_gmt + "Z").toISOString() : null,
  };
}

/** Woo kategori listesinden "Üst > Alt" yolları. */
export function buildCategoryPaths(list: { id: number; name: string; parent: number }[]): CategoryPaths {
  const byId = new Map(list.map((c) => [c.id, c]));
  const out: CategoryPaths = new Map();
  for (const c of list) {
    const names = [c.name];
    let p = c.parent, guard = 0;
    while (p && guard++ < 10) { const par = byId.get(p); if (!par) break; names.unshift(par.name); p = par.parent; }
    out.set(c.id, names.join(" > "));
  }
  return out;
}
