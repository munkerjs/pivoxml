// Trend Ürün Keşfi — Amazon liste / arama sayfası ayrıştırıcısı (yalnız sunucu; cheerio). Saf tipler/süzgeçler trends.ts'te.
// Kategori sayfası grid'dir (`data-client-recs-list` = tüm sıra + ASIN + yükseliş %; DOM'da ilk ~30 ürünün başlık/görseli/fiyatı),
// kök sayfa kategori başına karuseldir (`data-a-carousel-options` id_list). Departmanlar sol menüdeki /gp/<liste>/<slug>/
// linklerinden, alt kategoriler /gp/<liste>/<slug>/<düğüm>/ linklerinden okunur.
// Arama sonuç sayfası (/s?k=…): `parseSearchPage` — kart başına ASIN, başlık, görsel, fiyat (+liste fiyatı), puan, değerlendirme
// sayısı, "geçen ay X+ satın alındı", Prime, Çok Satan / Amazon'un Seçimi rozeti, sponsorlu işareti. Kişisel veri OKUNMAZ.
import * as cheerio from "cheerio";
import { parseAmazonPrice, priceFromParts, currencyOf, parseRating, parseCount } from "./amazon";
import {
  parseBoughtPastMonth, parseCompactNumber, type SearchParse, type TrendDepartment, type TrendItem, type TrendList, type TrendParse,
} from "./trends";

const num = (s: string | undefined | null): number | null => {
  const d = (s ?? "").replace(/[^\d]/g, "");
  return d ? Number(d) : null;
};
/** "1,234%" / "1.234 %" / "+56%" → 1234 / 56. */
const pct = (s: string | undefined | null): number | null => {
  const m = (s ?? "").replace(/[.,\s](?=\d{3}\b)/g, "").match(/-?\d+(?:[.,]\d+)?/);
  return m ? Math.round(Number(m[0].replace(",", "."))) : null;
};
/** Görsel adresini makul boyuta çevir (._AC_UL300_SR300,200_ → ._AC_UL400_). */
const bigImage = (src: string | undefined): string | null => {
  if (!src || !/^https:\/\//.test(src)) return null;
  return src.replace(/\._[^/]*_\.(jpe?g|png|webp)$/i, "._AC_UL400_.$1");
};
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
/** "$9.99 - $19.99" gibi aralıkta ilk fiyat. */
const firstPrice = (t: string) => clean(t).split(/\s[-–]\s/)[0];

/** Bölüm başlıklarındaki "daha fazla" linkleri (departman adı değil). */
const SEE_MORE_RE = /^(see (more|less|all)|show (more|less|all)|daha (fazla|az)( göster)?|tümünü (gör|göster)|mehr (anzeigen|sehen)|weniger anzeigen|alle (anzeigen|ansehen)|voir (plus|moins|tout)|ver (más|menos|todo)|mostra (di più|altro|tutto)|meer (weergeven|bekijken)|toon meer|zobacz (więcej|wszystko)|visa (mer|fler|alla)|ver mais|もっと見る|すべて見る|عرض (المزيد|الكل))$/i;
/** Eski ayrıştırıcının önbelleğe yazdığı "See More" departmanlarını at; `dirty` = önbellek yeniden çekilmeli. */
export function cleanTrendDepartments(deps: TrendDepartment[]): { departments: TrendDepartment[]; dirty: boolean } {
  const departments = deps.filter((d) => !SEE_MORE_RE.test(d.name.trim()));
  return { departments, dirty: departments.length !== deps.length };
}
const LIST_PATH_CODE: Partial<Record<TrendList, string>> = { bestsellers: "zgbs" };

/**
 * Menü linki → kategori anahtarı ("kitchen" | "kitchen/289668"), değilse null. İki biçim: `/gp/<liste>/<slug>[/<düğüm>]` ve
 * amazon.com'un yeni Çok Satanlar biçimi `/Best-Sellers-<Ad>/zgbs/<slug>[/<düğüm>]` (ref=… / sorgu atılır).
 */
export function trendMenuLink(raw: string, list: TrendList): string | null {
  const href = raw.split("/ref=")[0].split("?")[0];
  const code = LIST_PATH_CODE[list];
  const re = new RegExp(`^(?:https?://[^/]+)?(?:/gp/${list}${code ? `|/[^/]+/${code}` : ""})/([a-z0-9-]+)(?:/(\\d{3,20}))?/?$`, "i");
  const m = href.match(re);
  if (!m || m[1].toLowerCase() === "ref") return null;
  return m[2] ? `${m[1].toLowerCase()}/${m[2]}` : m[1].toLowerCase();
}

/** current: açılan kategori (kendine giden menü linki alt kategori sayılmaz); domain: para birimi tahmini için. */
export function parseTrendPage(html: string, list: TrendList, current = "", domain = ""): TrendParse {
  const $ = cheerio.load(html);
  const byAsin = new Map<string, TrendItem>();
  const add = (asin: string, rank: number, extra: Partial<TrendItem> = {}) => {
    if (!/^[A-Z0-9]{10}$/.test(asin)) return;
    const cur = byAsin.get(asin);
    if (cur) { for (const [k, v] of Object.entries(extra)) if (v != null && (cur as unknown as Record<string, unknown>)[k] == null) (cur as unknown as Record<string, unknown>)[k] = v; return; }
    byAsin.set(asin, { asin, rank, title: null, image: null, ratings: null, pctChange: null, section: null, ...extra });
  };

  // 1) Kategori grid'i: tam sıra listesi (50) + yükseliş yüzdesi.
  $("[data-client-recs-list]").each((_, el) => {
    try {
      const arr = JSON.parse($(el).attr("data-client-recs-list") ?? "[]") as { id?: string; metadataMap?: Record<string, string> }[];
      for (const r of arr) {
        const md = r.metadataMap ?? {};
        add(String(r.id ?? ""), num(md["render.zg.rank"]) ?? byAsin.size + 1, { pctChange: pct(md["render.zg.bsms.percentageChange"]) });
      }
    } catch { /* bozuk JSON: DOM'dan okunur */ }
  });

  // 2) Kök sayfa: kategori başına karusel (id_list öğeleri JSON string).
  $("[data-a-carousel-options]").each((_, el) => {
    let opts: { ajax?: { id_list?: string[] } };
    try { opts = JSON.parse($(el).attr("data-a-carousel-options") ?? "{}"); } catch { return; }
    const ids = opts.ajax?.id_list ?? [];
    if (!ids.length) return;
    const section = $(el).closest("[id^='p13n-zg']").find("h2").first().text().trim()
      || $(el).parent().closest("div").find("h2").first().text().trim() || null;
    ids.forEach((raw, i) => {
      try {
        const r = JSON.parse(raw) as { id?: string; metadataMap?: Record<string, string> };
        add(String(r.id ?? ""), num(r.metadataMap?.["render.zg.rank"]) ?? i + 1, { section: section?.replace(/\s+/g, " ") ?? null });
      } catch { /* atla */ }
    });
  });

  // 3) DOM kartları: başlık, görsel, değerlendirme sayısı + puan, fiyat, (varsa) rozet sırası ve yüzde.
  $(".p13n-sc-uncoverable-faceout[id], [data-asin] .zg-grid-general-faceout").each((_, el) => {
    const card = $(el);
    const asin = (card.attr("id") || card.closest("[data-asin]").attr("data-asin") || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return;
    const root = card.closest("#gridItemRoot, .a-carousel-card, li").length ? card.closest("#gridItemRoot, .a-carousel-card, li") : card;
    const img = root.find("img").first();
    const title = (root.find("[class*='line-clamp']").first().text() || img.attr("alt") || "").replace(/\s+/g, " ").trim() || null;
    const rankTxt = root.find(".zg-bdg-text").first().text();
    const ratingLabel = root.find("a[aria-label]").filter((_, a) => /\d/.test($(a).attr("aria-label") ?? "") && /product-reviews|customerReviews/.test($(a).attr("href") ?? "")).first().attr("aria-label");
    const ratings = ratingLabel ? num(ratingLabel.split(/[,،]\s*(?=[\d.]+\s*\D*$)/).pop()) : num(root.find(".a-icon-row .a-size-small").first().text());
    const pctTxt = root.find(".zg-percent-change, [class*='percent-change']").first().text();
    const priceTxt = firstPrice(root.find("[class*='p13n-sc-price'], .a-price .a-offscreen").first().text());
    const price = parseAmazonPrice(priceTxt);
    const ratingTxt = ratingLabel || root.find(".a-icon-alt").first().text();
    add(asin, num(rankTxt) ?? byAsin.size + 1, {
      title, image: bigImage(img.attr("src")), ratings, pctChange: pct(pctTxt),
      price, currency: price != null ? currencyOf(priceTxt, domain) : null, rating: ratingTxt ? parseRating(ratingTxt) : null,
    });
  });

  const items = [...byAsin.values()].sort((a, b) => (a.section ?? "").localeCompare(b.section ?? "") || a.rank - b.rank);
  // Departmanlar (kök sayfada) + alt kategoriler (kategori sayfasında): aynı listenin sol menü linkleri.
  const departments: TrendDepartment[] = [];
  const seen = new Set<string>();
  // Menü ağacı varsa YALNIZ onun linkleri (bölüm başlıklarındaki "See More" linkleri de aynı listeye gider ama departman değildir).
  const nav = $("[class*='zg-browse-item'] a[href], #zg-left-col a[href], [role='treeitem'] a[href]");
  (nav.length ? nav : $("a[href]")).each((_, a) => {
    const m = trendMenuLink($(a).attr("href") ?? "", list);
    const name = $(a).text().replace(/\s+/g, " ").trim();
    if (!m || !name || name.length > 60 || SEE_MORE_RE.test(name)) return;
    if (seen.has(m) || (current && m === current)) return;
    seen.add(m); departments.push({ slug: m, name });
  });
  const empty = items.length === 0;
  return { items, departments: departments.sort((x, y) => x.name.localeCompare(y.name, "tr")), empty };
}

// ───────────────────────── Arama sonuç sayfası ─────────────────────────

const BEST_SELLER_RE = /best\s*-?\s*seller|çok satan|en çok satan|bestseller|meilleure vente|n[º°o]?\s*1 des ventes|más vendido|più venduto|bestseller|mest såld|ベストセラー|الأكثر مبيع/i;
const CHOICE_RE = /amazon['’]?s?\s*choice|amazon['’]?un seçimi|amazons tipp|choix d['’]amazon|elección de amazon|scelta amazon|keuze van amazon|amazon['’]?s val|wybór amazon|escolha da amazon|amazonおすすめ|overall pick|اختيار أمازون/i;
const SPONSORED_RE = /^(sponsored|sponsorlu|gesponsert|sponsorisé|patrocinado|sponsorizzato|gesponsord|sponsorowane|sponsrad|スポンサー|مُموَّل|إعلان)/i;
const SPONSORED_ANY = /sponsor|gesponsert|gesponsord|patrocinad|スポンサー/i;
const AD_PREFIX = /^(sponsored ad|sponsorlu reklam|sponsorlu|gesponserte anzeige|annonce sponsorisée|anuncio patrocinado|annuncio sponsorizzato|gesponsorde advertentie|reklama sponsorowana|sponsrad annons)\s*[-–—:]\s*/i;
const STARS_RE = /(out of|üzerinden|von|sur|de|su|van|z|av|di|من)\s*5|5\s*(yıldız|stars|sterne|étoiles|estrellas|stelle|sterren|gwiazdek|stjärnor)|5つ星/i;

type Card = ReturnType<cheerio.CheerioAPI>;

function readCardPrice(card: Card, domain: string): { price: number | null; currency: string | null; listPrice: number | null } {
  const scope = card.find(".a-price:not(.a-text-price)").first();
  let price: number | null = null;
  let text = "";
  if (scope.length) {
    text = clean(scope.find(".a-offscreen").first().text());
    const whole = scope.find(".a-price-whole").first();
    price = (whole.length ? priceFromParts(whole.text(), scope.find(".a-price-fraction").first().text()) : null) ?? parseAmazonPrice(text);
    if (!text) text = clean(scope.find(".a-price-symbol").first().text());
  }
  const listTxt = clean(card.find(".a-price.a-text-price .a-offscreen").first().text());
  const listPrice = parseAmazonPrice(listTxt);
  return { price, currency: price != null ? currencyOf(text, domain) : null, listPrice: listPrice != null && price != null && listPrice > price ? listPrice : null };
}

function readCardReviews($: cheerio.CheerioAPI, card: Card): number | null {
  // 1) Değerlendirme sayısı bileşeni / yorum bağlantısı: önce aria-label (tam sayı), sonra görünen metin ("(12.3K)").
  const cands = card.find("[data-csa-c-content-id*='ratings-count'], a[href*='customerReviews'], a[href*='#reviews'], span[aria-label][class*='s-underline']").toArray();
  for (const el of cands) {
    const e = $(el);
    const aria = e.attr("aria-label") ?? "";
    if (aria && /\d/.test(aria) && !STARS_RE.test(aria)) { const n = parseCount(aria); if (n != null) return n; }
    const txt = clean(e.find(".s-underline-text").first().text() || e.text());
    if (txt && !STARS_RE.test(txt) && /\d/.test(txt)) { const n = parseCompactNumber(txt); if (n != null) return n; }
  }
  // 2) Eski düzen: aria-label="1,234" span.
  const aria = card.find("span[aria-label]").filter((_, s) => /^[\d.,\s]+$/.test($(s).attr("aria-label") ?? "")).first().attr("aria-label");
  return aria ? parseCount(aria) : null;
}

/**
 * Arama sonuç sayfası → ürün kartları (sayfadaki sırayla; `startRank` = önceki sayfalardaki kart sayısı). Sponsorlu kartlar
 * işaretlenir (atılmaz; süzgeç karar verir). hasNext: "Sonraki" sayfa bağlantısı etkin mi.
 */
export function parseSearchPage(html: string, domain: string, startRank = 0): SearchParse {
  const $ = cheerio.load(html);
  const items: TrendItem[] = [];
  const seen = new Set<string>();
  $("[data-component-type='s-search-result'][data-asin]").each((_, el) => {
    const card = $(el);
    const asin = (card.attr("data-asin") ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin) || seen.has(asin)) return;
    seen.add(asin);
    const h2 = card.find("h2").first();
    const rawTitle = clean(h2.attr("aria-label") || h2.text()) || clean(card.find("img.s-image").first().attr("alt"));
    // Sponsorlu kartta başlık etiketi "Sponsored Ad – <ad>" olabilir: önek atılır, kart sponsorlu sayılır.
    const adPrefix = AD_PREFIX.test(rawTitle);
    const title = rawTitle.replace(AD_PREFIX, "") || null;
    const brandEl = card.find("[data-cy='title-recipe'] .a-size-base-plus.a-color-base, h5 .a-size-base-plus, .s-line-clamp-1 > .a-size-base-plus")
      .filter((_, b) => !$(b).closest("h2").length).first();
    const brand = clean(brandEl.text()) || null;
    const { price, currency, listPrice } = readCardPrice(card, domain);
    const starTxt = card.find("i[class*='a-icon-star'] .a-icon-alt, span[class*='a-icon-star'] .a-icon-alt").first().text()
      || card.find("[aria-label]").filter((_, a) => STARS_RE.test($(a).attr("aria-label") ?? "")).first().attr("aria-label") || "";
    let bought: number | null = null;
    card.find("span.a-color-secondary, span.a-size-base, [data-cy='reviews-block'] span").each((_, s) => {
      if (bought != null) return;
      const t = clean($(s).text());
      if (t.length <= 140) bought = parseBoughtPastMonth(t);
    });
    const badgeTxt = clean(card.find(".a-badge-text, .a-badge-label-inner, [data-component-type='s-status-badge-component'], .s-label-popover-default").text());
    const badgeAria = card.find("[aria-label]").map((_, a) => $(a).attr("aria-label")).get().join(" | ");
    const labelTxt = clean(card.find(".puis-label-popover-default, .puis-sponsored-label-text, .s-label-popover-default").first().text());
    items.push({
      asin, rank: startRank + items.length + 1, title,
      image: bigImage(card.find("img.s-image").first().attr("src")),
      ratings: readCardReviews($, card),
      pctChange: null, section: null,
      price, currency, listPrice,
      rating: starTxt ? parseRating(starTxt) : null,
      bought, brand: brand && brand !== title ? brand : null,
      prime: card.find("i.a-icon-prime, [aria-label='Amazon Prime'], .s-prime, [class*='a-icon-prime']").length > 0,
      bestSeller: card.find("[id$='-best-seller-label'], [id*='best-seller']").length > 0 || BEST_SELLER_RE.test(badgeTxt),
      amazonsChoice: card.find("[id$='-amazons-choice-label'], [id*='amazons-choice']").length > 0 || CHOICE_RE.test(badgeTxt) || CHOICE_RE.test(badgeAria),
      sponsored: adPrefix || card.hasClass("AdHolder")
        || card.find(".puis-sponsored-label-text, .s-sponsored-label-info-icon, .s-sponsored-label-text, [data-component-type='sp-sponsored-result']").length > 0
        || SPONSORED_ANY.test(badgeAria) || SPONSORED_RE.test(labelTxt),
    });
  });
  const next = $(".s-pagination-next").first();
  const hasNext = next.length > 0 && !next.hasClass("s-pagination-disabled") && !next.is("span");
  const recognized = items.length > 0 || $(".s-result-list, .s-search-results, [data-component-type='s-search-results'], .s-no-results-filler").length > 0
    || /s-search-result|s-no-outline|"noResults"/.test(html);
  return { items, hasNext, empty: items.length === 0, recognized };
}
