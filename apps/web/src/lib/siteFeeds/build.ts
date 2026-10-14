// Ayna satırlarından Google Merchant (RSS 2.0 + g:) ve Akakçe XML üretimi (saf). Çıktı eklentideki
// VST_Merchant ile alan alan aynıdır; kimlik (g:id = SKU, yoksa Woo id) korunur → Merchant geçmişi bozulmaz.
import { clamp, money, xmlText } from "./xml";
import type { Enrichment, SiteFeedConfig, SiteProductRow } from "./types";
import { validGtin } from "./mapWoo";

const MAX_TITLE = 150, MAX_EXTRA_IMAGES = 10;
export type SkipReason = "not_published" | "not_purchasable" | "hidden" | "no_price" | "no_image";
export interface Payload {
  id: string; title: string; description: string; link: string; image: string; gallery: string[];
  availability: string; price: string; salePrice: string; brand: string; gtin: string; mpn: string; condition: string;
  itemGroupId: string; productType: string[]; category: string; quantity: number; deliveryDays: number;
}

const taxed = (amount: number, row: SiteProductRow, parent: SiteProductRow | null, cfg: SiteFeedConfig) => {
  if (cfg.pricesTaxInclusive) return amount;
  const cls = row.taxClass === "parent" ? parent?.taxClass ?? "" : row.taxClass;
  const rate = cfg.taxRates[cls] ?? cfg.taxRates[""] ?? 0;
  return amount * (1 + rate / 100);
};

/** Tek ürün/varyasyonun ortak verisi; uygun değilse atlama nedeni. */
export function payloadOf(row: SiteProductRow, parent: SiteProductRow | null, cfg: SiteFeedConfig, enrich?: Enrichment): Payload | SkipReason {
  if (row.status !== "publish" && (parent?.status ?? row.status) !== "publish") return "not_published";
  if (!row.purchasable) return "not_purchasable";
  if (!(parent ?? row).visible) return "hidden";
  const title = clamp(parent ? `${parent.name}${row.variantSuffix ? ` - ${row.variantSuffix}` : ""}` : row.name, MAX_TITLE);
  const description = clamp(row.description || parent?.description || row.shortDescription || parent?.shortDescription || title, 5000);
  const image = row.image || parent?.image || "";
  const gallery = (parent ?? row).gallery.filter((g) => g && g !== image).slice(0, MAX_EXTRA_IMAGES);
  const base = row.regularPrice ?? row.salePrice;
  if (base == null) return "no_price";
  if (!image) return "no_image";
  const price = money(taxed(base, row, parent, cfg));
  const salePrice = row.onSale && row.salePrice != null && row.salePrice < base ? money(taxed(row.salePrice, row, parent, cfg)) : "";
  const availability = row.preorder ? "preorder" : row.stockStatus === "onbackorder" ? "backorder" : row.stockStatus === "instock" ? "in_stock" : "out_of_stock";
  const e = enrich?.get(row.wooId) ?? (parent ? enrich?.get(parent.wooId) : undefined);
  const brand = (parent ?? row).brand || row.brand || e?.brand || cfg.brandFallback || cfg.siteName;
  // GTIN varyasyona özeldir (parent'tan miras alınmaz → "duplicate GTIN" reddi olmasın).
  const gtin = row.gtin || validGtin(enrich?.get(row.wooId)?.gtin) || "";
  const mpn = row.mpn || parent?.mpn || "";
  const condition = ["new", "refurbished", "used"].includes(row.condition ?? "") ? row.condition! : "new";
  const qty = row.stockQuantity ?? (row.stockStatus === "instock" ? 10 : 0);
  return {
    id: row.sku || String(row.wooId), title, description, link: row.link || parent?.link || "", image, gallery,
    availability, price, salePrice, brand, gtin, mpn, condition,
    itemGroupId: parent ? String(parent.wooId) : "", productType: (parent ?? row).categoryPaths.slice(0, 5),
    category: (parent ?? row).firstCategory || "Genel", quantity: Math.max(0, qty), deliveryDays: Math.max(0, row.deliveryDays ?? 0),
  };
}

const tag = (name: string, v: string) => (v === "" ? "" : `\t\t<${name}>${xmlText(v)}</${name}>\n`);
export function googleItem(d: Payload, cfg: SiteFeedConfig): string {
  let x = "\t<item>\n" + tag("g:id", d.id) + tag("g:title", d.title) + tag("g:description", d.description) + tag("g:link", d.link) + tag("g:image_link", d.image);
  for (const g of d.gallery) x += tag("g:additional_image_link", g);
  x += tag("g:availability", d.availability) + tag("g:price", `${d.price} ${cfg.currency}`);
  if (d.salePrice) x += tag("g:sale_price", `${d.salePrice} ${cfg.currency}`);
  x += tag("g:condition", d.condition) + tag("g:brand", d.brand) + tag("g:gtin", d.gtin) + tag("g:mpn", d.mpn);
  if (!d.gtin && (!d.mpn || !d.brand)) x += tag("g:identifier_exists", "no");
  x += tag("g:item_group_id", d.itemGroupId);
  for (const p of d.productType) x += tag("g:product_type", p);
  x += tag("g:google_product_category", cfg.googleCategory);
  return x + "\t</item>\n";
}
export function akakceItem(d: Payload, cfg: SiteFeedConfig): string {
  const ship = cfg.akakceFreeMin > 0 && Number(d.price) >= cfg.akakceFreeMin ? 0 : cfg.akakceFlatCost;
  const desc = d.description.replace(/]]>/g, "]]]]><![CDATA[>");
  return "\t<product>\n"
    + `\t\t<sku>${xmlText(d.id)}</sku>\n\t\t<name>${xmlText(clamp(d.title, 200))}</name>\n\t\t<url>${xmlText(d.link)}</url>\n\t\t<imgUrl>${xmlText(d.image)}</imgUrl>\n`
    + `\t\t<description><![CDATA[${desc}]]></description>\n\t\t<price>${xmlText(d.price)}</price>\n\t\t<shipPrice>${money(ship)}</shipPrice>\n`
    + `\t\t<dayOfDelivery>${d.deliveryDays}</dayOfDelivery>\n\t\t<expressDeliveryTime>12</expressDeliveryTime>\n\t\t<quantity>${d.quantity}</quantity>\n`
    + `\t\t<productBrand>${xmlText(d.brand)}</productBrand>\n\t\t<productCategory>${xmlText(d.category)}</productCategory>\n\t</product>\n`;
}

export interface FeedBuild { google: string; akakce: string; items: number; skipped: Partial<Record<SkipReason, number>> }
/** Tüm satırlardan iki feed'i üretir. Varyasyonlu ana ürün kendisi çıkmaz; varyasyonları ayrı item olur. */
export function buildFeeds(rows: SiteProductRow[], cfg: SiteFeedConfig, enrich?: Enrichment): FeedBuild {
  const parents = new Map(rows.filter((r) => r.kind === "variable").map((r) => [r.wooId, r]));
  const g: string[] = [], a: string[] = [];
  const skipped: FeedBuild["skipped"] = {};
  let items = 0;
  for (const r of rows) {
    if (r.kind === "variable") continue;
    const parent = r.kind === "variation" ? parents.get(r.parentId ?? -1) ?? null : null;
    if (r.kind === "variation" && !parent) continue; // üst ürün sitede yok/yayında değil
    const d = payloadOf(r, parent, cfg, enrich);
    if (typeof d === "string") { skipped[d] = (skipped[d] ?? 0) + 1; continue; }
    g.push(googleItem(d, cfg)); a.push(akakceItem(d, cfg)); items++;
  }
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n\t<title>${xmlText(cfg.siteName)}</title>\n\t<link>${xmlText(cfg.siteUrl)}</link>\n\t<description>${xmlText(cfg.siteName)}</description>\n`;
  return {
    google: head + g.join("") + "</channel>\n</rss>\n",
    akakce: `<?xml version="1.0" encoding="UTF-8"?>\n<products>\n` + a.join("") + "</products>\n",
    items, skipped,
  };
}
