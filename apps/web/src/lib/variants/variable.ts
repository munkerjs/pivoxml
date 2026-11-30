// Varyasyonlu ürün (0209) — SAF gövde kurucuları (istemci de import edebilir; ağ/DB yok).
// Elle renk grubu bir sitede TEK WooCommerce ürünü (type=variable) olur; her renk kartı bir varyasyondur.
// Nitelik YEREL "Renk" niteliğidir (global pa_renk değil): terim/taksonomi oluşturmadan her sitede aynı çalışır.

export const VARIANT_ATTR = "Renk";

/** Varyasyonların "Renk" seçeneği ↔ yayın kaydı eşlemesinde kullanılan normal biçim. */
export const colorKey = (c: string) => c.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");

/** Ana ürün adı önerisi: ilk kartın adından rengi çıkarır ("Kalem Mavi 0.7" + Mavi → "Kalem 0.7"). Renk adda yoksa ad aynen. */
export function stripColorFromName(name: string, color: string): string {
  const n = name.trim();
  const c = color.trim();
  if (!c) return n;
  const i = n.toLocaleLowerCase("tr-TR").lastIndexOf(c.toLocaleLowerCase("tr-TR"));
  if (i < 0) return n;
  const before = i > 0 ? n[i - 1] : " ";
  const after = n[i + c.length] ?? " ";
  if (/[\p{L}\p{N}]/u.test(before) || /[\p{L}\p{N}]/u.test(after)) return n;
  return (n.slice(0, i) + n.slice(i + c.length)).replace(/\s*[-–]\s*$/, "").replace(/\s{2,}/g, " ").trim() || n;
}

export interface VariantMemberInput {
  color: string; sku: string | null;
  regular: number;                         // siteye giden normal fiyat (kanalın KDV ayarına göre)
  sale: Record<string, string>;            // saleFields çıktısı (indirim yoksa {sale_price:""} vb.)
  stock: number;
  weight: string | null; dims: { length: string; width: string; height: string } | null;
  imageId: number | null;                  // varyasyon görseli (WP medya id)
}

/** Ana ürünün "Renk" niteliği: sıralı, tekil seçenekler. Varsayılan seçim = stokta olan ilk renk (yoksa ilk renk). */
export function parentAttributes(members: Pick<VariantMemberInput, "color" | "stock">[]): {
  attributes: { name: string; position: number; visible: boolean; variation: boolean; options: string[] }[];
  default_attributes: { name: string; option: string }[];
} {
  const seen = new Set<string>();
  const options: string[] = [];
  for (const m of members) { const k = colorKey(m.color); if (k && !seen.has(k)) { seen.add(k); options.push(m.color.trim()); } }
  const def = members.find((m) => m.stock > 0)?.color.trim() ?? options[0];
  return {
    attributes: [{ name: VARIANT_ATTR, position: 0, visible: true, variation: true, options }],
    default_attributes: def ? [{ name: VARIANT_ATTR, option: def }] : [],
  };
}

/** Varyasyon gövdesi. Oluşturmada SKU + görsel de gider; güncellemede yalnız fiyat/stok/renk (+ölçü/ağırlık). */
export function variationBody(m: VariantMemberInput, create: boolean): Record<string, unknown> {
  const b: Record<string, unknown> = {
    regular_price: m.regular.toFixed(2), ...m.sale,
    manage_stock: true, stock_quantity: m.stock, stock_status: m.stock > 0 ? "instock" : "outofstock",
    attributes: [{ name: VARIANT_ATTR, option: m.color.trim() }],
    status: "publish",
  };
  if (m.weight) b.weight = m.weight;
  if (m.dims) b.dimensions = m.dims;
  if (create) {
    if (m.sku) b.sku = m.sku;
    if (m.imageId) b.image = { id: m.imageId };
  }
  return b;
}

/** Basit ürün gövdesindeki, varyasyonda olmayan / ana ürüne ait alanları atar (senkron PUT'u varyasyona yönlenince). */
export function toVariationPatch(body: Record<string, unknown>): Record<string, unknown> {
  const out = { ...body };
  for (const k of ["name", "description", "short_description", "categories", "brands", "images", "featured", "attributes", "slug", "type", "tags"]) delete out[k];
  return out;
}

/** Woo REST yolu: varyasyon yayını ise /products/<ana>/variations/<id>, değilse /products/<id>. */
export function wooItemPath(pub: { wooProductId: number | null; wooParentId?: number | null }): string {
  return pub.wooParentId ? `/products/${pub.wooParentId}/variations/${pub.wooProductId}` : `/products/${pub.wooProductId}`;
}
