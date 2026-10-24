// Rakip ürün keşfi — saf ayrıştırıcılar (IO yok; worker ve testler kullanır): robots.txt (sitemap + AI bot izinleri),
// llms.txt (rakibin AI'a öne çıkardığı sayfalar), sitemap XML, URL'den ürün başlığı, sayfadaki JSON-LD Product.

/** İzlediğimiz AI tarayıcıları (robots.txt'te izinli/engelli). */
export const AI_BOTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-Web", "anthropic-ai", "PerplexityBot",
  "Google-Extended", "Applebot-Extended", "Meta-ExternalAgent", "CCBot", "Bytespider",
] as const;
export type BotAccess = "allowed" | "blocked" | "partial";

interface RobotsGroup { agents: string[]; allow: string[]; disallow: string[] }
export interface RobotsInfo {
  sitemaps: string[];
  /** AI botu → izin durumu ("partial" = bazı yollar kapalı). explicit = robots.txt'te adıyla anılıyor. */
  aiBots: Record<string, { access: BotAccess; explicit: boolean }>;
  /** Genel ("*") grubun kuralları — kendi tarayıcımız için. */
  general: { allow: string[]; disallow: string[] };
}

export function parseRobots(text: string): RobotsInfo {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let cur: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of (text ?? "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === "sitemap") { if (/^https?:\/\//i.test(val)) sitemaps.push(val); continue; }
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], allow: [], disallow: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (key === "allow" && val) cur.allow.push(val);
    else if (key === "disallow" && val) cur.disallow.push(val);
  }
  const star = groups.find((g) => g.agents.includes("*"));
  const accessOf = (g: RobotsGroup | undefined): BotAccess => {
    if (!g || !g.disallow.length) return "allowed";
    if (g.disallow.includes("/") && !g.allow.some((a) => a === "/" || a === "/*")) return "blocked";
    return "partial";
  };
  const aiBots: RobotsInfo["aiBots"] = {};
  for (const bot of AI_BOTS) {
    const own = groups.find((g) => g.agents.includes(bot.toLowerCase()));
    // Adıyla anılmayan bot "*" grubunu izler; oradaki sıradan yasaklar (/sepet, /hesabim) kısıt sayılmaz — yalnız "/" engeli sayılır.
    const access = own ? accessOf(own) : accessOf(star) === "blocked" ? "blocked" : "allowed";
    aiBots[bot] = { access, explicit: !!own };
  }
  return { sitemaps: [...new Set(sitemaps)], aiBots, general: { allow: star?.allow ?? [], disallow: star?.disallow ?? [] } };
}

/** robots.txt "*" grubuna göre yol taranabilir mi (en uzun eşleşen kural kazanır; * ve $ desteklenir). */
export function robotsAllows(general: RobotsInfo["general"], pathname: string): boolean {
  const toRe = (p: string) => new RegExp("^" + p.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$|\$$/, "$"));
  let best: { len: number; allow: boolean } | null = null;
  for (const [list, allow] of [[general.disallow, false], [general.allow, true]] as const) {
    for (const p of list) {
      try { if (toRe(p).test(pathname) && (!best || p.length > best.len || (p.length === best.len && allow))) best = { len: p.length, allow }; } catch { /* bozuk kural */ }
    }
  }
  return best ? best.allow : true;
}

/** llms.txt / llms-full.txt: aynı alan adındaki bağlantılar (markdown [ad](url) + çıplak URL). */
export function parseLlms(text: string, host: string): { url: string; title: string | null }[] {
  const out = new Map<string, string | null>();
  const h = host.replace(/^www\./, "");
  const add = (u: string, title: string | null) => {
    try {
      const url = new URL(u.trim());
      if (url.hostname.replace(/^www\./, "") !== h) return;
      url.hash = "";
      if (!out.has(url.href)) out.set(url.href, title);
    } catch { /* geçersiz */ }
  };
  for (const m of (text ?? "").matchAll(/\[([^\]]{1,300})\]\((https?:\/\/[^)\s]+)\)/g)) add(m[2], m[1].trim());
  for (const m of (text ?? "").matchAll(/(?<![(\w])(https?:\/\/[^\s)<>"']+)/g)) add(m[1], null);
  return [...out].map(([url, title]) => ({ url, title }));
}

export interface SitemapEntry { loc: string; lastmod: string | null; imageTitle: string | null }
/** Sitemap XML: index ise alt sitemap'ler, urlset ise sayfalar (+ lastmod, image:title). Regex tabanlı — büyük dosyada hızlı. */
export function parseSitemap(xml: string): { kind: "index" | "urlset" | "unknown"; entries: SitemapEntry[] } {
  const s = xml ?? "";
  const unesc = (v: string) => v.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
  const tag = (block: string, name: string) => { const m = block.match(new RegExp(`<(?:[\\w-]+:)?${name}>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`)); return m ? unesc(m[1]) : null; };
  const isIndex = /<(?:[\w-]+:)?sitemapindex[\s>]/.test(s);
  const blockRe = isIndex ? /<(?:[\w-]+:)?sitemap>([\s\S]*?)<\/(?:[\w-]+:)?sitemap>/g : /<(?:[\w-]+:)?url>([\s\S]*?)<\/(?:[\w-]+:)?url>/g;
  const entries: SitemapEntry[] = [];
  for (const m of s.matchAll(blockRe)) {
    const loc = tag(m[1], "loc");
    if (!loc) continue;
    entries.push({ loc, lastmod: tag(m[1], "lastmod"), imageTitle: isIndex ? null : tag(m[1], "title") });
  }
  return { kind: isIndex ? "index" : /<(?:[\w-]+:)?urlset[\s>]/.test(s) ? "urlset" : "unknown", entries };
}

/** Alt sitemap ürün sitemap'i gibi mi (WooCommerce product-sitemap, Shopify sitemap_products, "urun" vb.). */
export const isProductSitemap = (u: string) => /product|urun|ürün|products/i.test(u);
const NON_PRODUCT = /\/(kategori|category|categories|kategoriler|etiket|tag|tags|marka|brand|brands|blog|haber|news|sayfa|page|pages|post|author|yazar|collections?|kampanya|iletisim|hakkimizda|sepet|cart|checkout|hesabim|account|search|arama)(\/|$)/i;
/** Ürün sayfası olabilir mi: ürün sitemap'inden geliyorsa evet; değilse kategori/blog/sayfa yollarını ele. */
export function isLikelyProductUrl(u: string, fromProductSitemap: boolean): boolean {
  try {
    const url = new URL(u);
    if (url.pathname === "/" || /\.(jpe?g|png|webp|gif|pdf|xml)$/i.test(url.pathname)) return false;
    if (fromProductSitemap) return true;
    if (NON_PRODUCT.test(url.pathname)) return false;
    return slugTitle(u).split(" ").filter((w) => w.length >= 2).length >= 2;
  } catch { return false; }
}

/** URL'den ürün başlığı: son anlamlı yol parçası (".html", "-p-123" vb. temizlenir), tire/alt çizgi → boşluk. */
export function slugTitle(u: string): string {
  let path: string;
  try { path = decodeURIComponent(new URL(u).pathname); } catch { return ""; }
  const segs = path.split("/").filter(Boolean).map((s) => s.replace(/\.(html?|php|aspx?)$/i, ""));
  // Son parça yalnız sayıysa (/urun/12345) bir öncekini al.
  let seg = segs.pop() ?? "";
  if (/^\d+$/.test(seg) && segs.length) seg = segs.pop() ?? seg;
  // Sondaki site içi ürün numarası ("-p-99039", "-p99039", "-pr-123", "_i123") üretici numarası sanılmasın.
  seg = seg.replace(/[-_](?:p|pr|prd|i|u|urun|id)[-_]?\d{3,}$/i, "");
  // URL'de ondalık nokta kaybolur ("0.7" → "0-7", "1.0" → "1-0"): uç kalınlığı vb. geri kur (aksi halde 0.5 ↔ 1.0 ayırt edilemez).
  return seg.replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim().replace(/(^|\s)([01]) (\d)(?=\s|$)/g, "$1$2.$3");
}

export interface PageProduct {
  name: string | null; sku: string | null; mpn: string | null; gtin: string | null; brand: string | null;
  price: number | null; currency: string | null; inStock: boolean | null; image: string | null;
}
/** Sayfadaki ürün verisi: JSON-LD (schema.org Product) → microdata (itemprop; Ideasoft/Ticimax vb.) → og:image/og:title.
 *  Hiçbiri yoksa null. */
export function parsePageProduct(html: string): PageProduct | null {
  const ld = parseJsonLdProduct(html);
  const md = parseMicrodataProduct(html);
  const og = parseOpenGraph(html);
  if (!ld && !md && !og.image && !og.title) return null;
  const pick = <K extends keyof PageProduct>(k: K): PageProduct[K] => (ld?.[k] ?? md?.[k] ?? null) as PageProduct[K];
  return {
    name: pick("name") ?? og.title, sku: pick("sku"), mpn: pick("mpn"), gtin: pick("gtin"), brand: pick("brand"),
    price: pick("price"), currency: pick("currency"), inStock: pick("inStock"), image: pick("image") ?? og.image,
  };
}

const absUrl = (u: string | null) => (u ? (u.startsWith("//") ? `https:${u}` : u) : null);
const decodeEnt = (v: string) => v.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

/** og:image / og:title (+ product:price:amount). */
export function parseOpenGraph(html: string): { image: string | null; title: string | null } {
  const meta = (prop: string) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, "i");
    const tag = (html ?? "").match(re)?.[0];
    const c = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    return c ? decodeEnt(c) : null;
  };
  return { image: absUrl(meta("og:image")), title: meta("og:title") };
}

/** schema.org microdata (itemprop) — JSON-LD yayınlamayan altyapılar (Ideasoft, Ticimax, eski temalar). */
export function parseMicrodataProduct(html: string): PageProduct | null {
  const h = html ?? "";
  if (!/itemprop=["'](?:name|price|sku|image)["']/i.test(h)) return null;
  // İlk eşleşen itemprop'un değeri: content/src/href özniteliği ya da etiket içi metin.
  const prop = (name: string): string | null => {
    const re = new RegExp(`<([a-z0-9]+)([^>]*\\bitemprop=["']${name}["'][^>]*)>([^<]*)`, "i");
    const m = h.match(re);
    if (!m) return null;
    const attrs = m[2];
    const attr = attrs.match(/\b(?:content|src|href)=["']([^"']*)["']/i)?.[1];
    const v = attr ?? m[3];
    return v && v.trim() ? decodeEnt(v) : null;
  };
  const priceRaw = prop("price");
  const price = priceRaw == null ? null : Number(priceRaw.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  const avail = prop("availability");
  // Marka çoğu zaman iç içe: <div itemprop="brand"><span itemprop="name">Kraf</span></div> — önce content, sonra iç ad.
  const brandBlock = h.match(/itemprop=["']brand["'][^>]*>([\s\S]{0,400}?)<\//i);
  const brandInner = brandBlock ? (brandBlock[1].match(/\bcontent=["']([^"']+)["']/i)?.[1] ?? brandBlock[1].replace(/<[^>]+>/g, " ")) : null;
  const brand = prop("brand") ?? (brandInner && decodeEnt(brandInner) ? decodeEnt(brandInner) : null);
  return {
    name: prop("name"), sku: prop("sku"), mpn: prop("mpn"), gtin: prop("gtin13") ?? prop("gtin") ?? prop("gtin12") ?? prop("gtin8"),
    brand, price: price != null && Number.isFinite(price) && price > 0 ? price : null, currency: prop("priceCurrency"),
    inStock: avail ? /InStock|LimitedAvailability|PreOrder/i.test(avail) : null, image: absUrl(prop("image")),
  };
}

/** Sayfadaki JSON-LD (schema.org Product) — ad, SKU, MPN, barkod, marka, fiyat, stok. Yoksa null. */
export function parseJsonLdProduct(html: string): PageProduct | null {
  const blocks = [...(html ?? "").matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const products: Record<string, unknown>[] = [];
  const visit = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(visit); return; }
    const o = n as Record<string, unknown>;
    const t = o["@type"];
    if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) products.push(o);
    if (o["@graph"]) visit(o["@graph"]);
    if (o.mainEntity) visit(o.mainEntity);
  };
  for (const b of blocks) { try { visit(JSON.parse(b.trim())); } catch { /* bozuk JSON-LD */ } }
  const p = products[0];
  if (!p) return null;
  const str = (v: unknown) => (v == null || v === "" ? null : String(Array.isArray(v) ? v[0] : v).trim() || null);
  const offersRaw = Array.isArray(p.offers) ? p.offers[0] : p.offers;
  const offers = (offersRaw && typeof offersRaw === "object" ? offersRaw : {}) as Record<string, unknown>;
  const priceRaw = offers.price ?? offers.lowPrice ?? (offers.priceSpecification as Record<string, unknown> | undefined)?.price;
  const price = priceRaw == null ? null : Number(String(priceRaw).replace(",", "."));
  const brand = p.brand && typeof p.brand === "object" ? str((p.brand as Record<string, unknown>).name) : str(p.brand);
  const avail = str(offers.availability);
  const img = Array.isArray(p.image) ? p.image[0] : p.image;
  return {
    name: str(p.name), sku: str(p.sku), mpn: str(p.mpn),
    gtin: str(p.gtin13 ?? p.gtin ?? p.gtin12 ?? p.gtin14 ?? p.gtin8 ?? p.ean),
    brand, price: price != null && Number.isFinite(price) ? price : null, currency: str(offers.priceCurrency),
    inStock: avail ? /InStock|LimitedAvailability|PreOrder/i.test(avail) : null,
    image: img && typeof img === "object" ? str((img as Record<string, unknown>).url) : str(img),
  };
}
