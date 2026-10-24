import { numStrOrNull } from "@velocity/db";
import * as cheerio from "cheerio";
import { JSDOM } from "jsdom";

export interface Selectors {
  nameSel?: string | null; nameType?: "css" | "xpath";
  brandSel?: string | null; brandType: "css" | "xpath";
  breadcrumbSel?: string | null; breadcrumbType: "css" | "xpath";
  priceSel?: string | null; priceType: "css" | "xpath";
  salePriceSel?: string | null; salePriceType: "css" | "xpath";
  skuSel?: string | null; skuType: "css" | "xpath";
  stockSel?: string | null; stockType: "css" | "xpath";
  imageSel?: string | null; imageType?: "css" | "xpath";
}
export interface Extracted {
  name: string | null; brand: string | null; category: string | null; price: number | null; salePrice: number | null;
  sku: string | null; stock: string | null;
  /** Görsel adresi (göreli olabilir — çağıran sayfa adresine göre çözer). */
  image: string | null;
}

export function parsePrice(s: string | null): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/[\d.,]+/);
  if (!m) return null;
  // numStrOrNull TR/EN karışık formatı tutarlı çözer ("1.299,90"->1299.9, "1,299.90"->1299.9).
  // Eski kod virgül YOKSA noktayı olduğu gibi bırakıp "2.450"i 2.45 okuyordu (binlik-nokta bug'ı).
  const norm = numStrOrNull(m[0]);
  const n = norm == null ? NaN : parseFloat(norm);
  return Number.isFinite(n) ? n : null;
}

// Görsel: metin değil öznitelik — lazy-load (data-src/data-original/data-lazy) önce, sonra src, srcset ilk aday, meta content, link href.
const IMG_ATTRS = ["data-src", "data-original", "data-lazy", "data-zoom-image", "data-large", "src", "srcset", "data-srcset", "content", "href"];
const firstSrc = (v: string | null | undefined) => (v ? v.split(",")[0].trim().split(/\s+/)[0] || null : null);
function cssImage($: cheerio.CheerioAPI, sel: string): string | null {
  try {
    const el = $(sel).first();
    if (!el.length) return null;
    for (const a of IMG_ATTRS) { const v = firstSrc(el.attr(a)); if (v && !v.startsWith("data:")) return v; }
    const inner = el.find("img").first();
    for (const a of IMG_ATTRS) { const v = firstSrc(inner.attr(a)); if (v && !v.startsWith("data:")) return v; }
    return null;
  } catch { return null; }
}
function xpathImage(win: { document: unknown; XPathResult: { FIRST_ORDERED_NODE_TYPE: number } }, sel: string): string | null {
  try {
    const doc = win.document as { evaluate: (s: string, c: unknown, r: null, t: number, n: null) => { singleNodeValue: { nodeType: number; textContent?: string | null; getAttribute?: (n: string) => string | null; querySelector?: (s: string) => { getAttribute: (n: string) => string | null } | null } | null } };
    const node = doc.evaluate(sel, doc, null, win.XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    if (!node) return null;
    if (node.nodeType === 2) return firstSrc(node.textContent); // //img/@src
    for (const a of IMG_ATTRS) { const v = firstSrc(node.getAttribute?.(a)); if (v && !v.startsWith("data:")) return v; }
    const img = node.querySelector?.("img");
    for (const a of IMG_ATTRS) { const v = firstSrc(img?.getAttribute(a)); if (v && !v.startsWith("data:")) return v; }
    return null;
  } catch { return null; }
}

function cssTexts($: cheerio.CheerioAPI, sel: string): string[] {
  try { return $(sel).map((_, el) => $(el).text().trim()).get().filter(Boolean); } catch { return []; }
}

// XPath, gerçek dünya HTML'inde (kapanmamış etiketler vb.) katı XML parser'ıyla ÇALIŞMAZ — @xmldom
// fatal ParseError atar ve her selector boş döner. jsdom tarayıcı gibi HTML5 parse eder + document.evaluate
// ile XPath'i güvenilir çalıştırır (tarayıcının "Copy XPath" çıktısı da bu DOM'a göre üretildiği için uyumlu).
// win/doc jsdom kaynaklı; lib.dom tipleriyle çakışmasın diye gevşek tutulur (sunucu tarafı yardımcı).
function xpathTexts(win: { document: unknown; XPathResult: { ORDERED_NODE_SNAPSHOT_TYPE: number } }, sel: string): string[] {
  try {
    const doc = win.document as { evaluate: (s: string, c: unknown, r: null, t: number, n: null) => { snapshotLength: number; snapshotItem: (i: number) => { textContent?: string | null } | null } };
    const res = doc.evaluate(sel, doc, null, win.XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    const out: string[] = [];
    for (let i = 0; i < res.snapshotLength; i++) {
      const t = (res.snapshotItem(i)?.textContent ?? "").trim();
      if (t) out.push(t);
    }
    return out;
  } catch { return []; }
}

export function extract(html: string, s: Selectors): Extracted {
  const $ = cheerio.load(html);
  // jsdom yalnızca gerçekten XPath gerekiyorsa (ve tek sefer) kurulur.
  // win'i loose tutuyoruz: closure içinde atandığı için TS aksi halde tipini daraltıyor.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let win: any = null;
  const all = (sel: string | null | undefined, type: "css" | "xpath"): string[] => {
    if (!sel) return [];
    if (type === "xpath") {
      win ??= new JSDOM(html).window;
      return xpathTexts(win, sel);
    }
    return cssTexts($, sel);
  };
  const first = (sel: string | null | undefined, type: "css" | "xpath"): string | null => {
    const a = all(sel, type);
    return a.length ? a[0] : null;
  };

  const bc = all(s.breadcrumbSel, s.breadcrumbType);
  const result: Extracted = {
    name: first(s.nameSel, s.nameType ?? "css"),
    brand: first(s.brandSel, s.brandType),
    category: bc.length ? bc.join(" › ") : null,
    price: parsePrice(first(s.priceSel, s.priceType)),
    salePrice: parsePrice(first(s.salePriceSel, s.salePriceType)),
    sku: first(s.skuSel, s.skuType),
    stock: first(s.stockSel, s.stockType),
    image: !s.imageSel ? null : (s.imageType ?? "css") === "xpath" ? xpathImage((win ??= new JSDOM(html).window), s.imageSel) : cssImage($, s.imageSel),
  };
  if (win) win.close();
  return result;
}
