import * as cheerio from "cheerio";
import { DOMParser } from "@xmldom/xmldom";
import * as xpath from "xpath";

export interface Selectors {
  nameSel?: string | null; nameType?: "css" | "xpath";
  brandSel?: string | null; brandType: "css" | "xpath";
  breadcrumbSel?: string | null; breadcrumbType: "css" | "xpath";
  priceSel?: string | null; priceType: "css" | "xpath";
  salePriceSel?: string | null; salePriceType: "css" | "xpath";
  skuSel?: string | null; skuType: "css" | "xpath";
  stockSel?: string | null; stockType: "css" | "xpath";
}
export interface Extracted {
  name: string | null; brand: string | null; category: string | null; price: number | null; salePrice: number | null;
  sku: string | null; stock: string | null;
}

export function parsePrice(s: string | null): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/[\d.,]+/);
  if (!m) return null;
  let t = m[0];
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

function selectAll(html: string, sel: string | null | undefined, type: "css" | "xpath"): string[] {
  if (!sel) return [];
  try {
    if (type === "css") {
      const $ = cheerio.load(html);
      return $(sel).map((_, el) => $(el).text().trim()).get().filter(Boolean);
    }
    const doc = new DOMParser({ errorHandler: () => {} }).parseFromString(html, "text/html");
    const nodes = xpath.select(sel, doc as unknown as Node) as unknown as { textContent?: string; nodeValue?: string }[];
    return (Array.isArray(nodes) ? nodes : [nodes]).map((n) => (n?.textContent ?? n?.nodeValue ?? "").trim()).filter(Boolean);
  } catch { return []; }
}
const first = (a: string[]): string | null => (a.length ? a[0] : null);

export function extract(html: string, s: Selectors): Extracted {
  const bc = selectAll(html, s.breadcrumbSel, s.breadcrumbType);
  return {
    name: first(selectAll(html, s.nameSel, s.nameType ?? "css")),
    brand: first(selectAll(html, s.brandSel, s.brandType)),
    category: bc.length ? bc.join(" › ") : null,
    price: parsePrice(first(selectAll(html, s.priceSel, s.priceType))),
    salePrice: parsePrice(first(selectAll(html, s.salePriceSel, s.salePriceType))),
    sku: first(selectAll(html, s.skuSel, s.skuType)),
    stock: first(selectAll(html, s.stockSel, s.stockType)),
  };
}
