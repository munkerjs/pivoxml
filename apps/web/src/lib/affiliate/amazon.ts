// Amazon ürün sayfası ayrıştırıcı (saf; ağ yok). Ürün sayfası HTML'inden başlık/fiyat/puan/görsel/video/özellik/
// teknik bilgi ve sayfadaki yorumları çıkarır. Aynı yorum seçicileri "Tüm yorumlar" sayfasında da çalışır →
// kullanıcı oturum açıkken kaydettiği yorum sayfası HTML'i de içe aktarılabilir.
// Worker'dan da çağrılabilir: yalnız göreli/paket import.
import * as cheerio from "cheerio";
import type { AffiliateScrapeData, AffiliateReviewInput, AffiliateVideo, AffiliateSpec, AffiliateReviewInsights, AffiliateInsightAspect } from "@velocity/db";

export interface AmazonRef { domain: string; asin: string }

const ASIN_RE = /(?:\/dp\/|\/gp\/product\/|\/gp\/aw\/d\/|\/product-reviews\/|\/exec\/obidos\/asin\/|\/o\/ASIN\/)([A-Z0-9]{10})(?:[/?#]|$)/i;

/**
 * Dünyadaki Amazon pazaryerleri: ad, yerel para birimi ve sayfa dili. Para birimi önemli: Amazon yabancı IP'ye fiyatı
 * ziyaretçinin para birimine ÇEVİRİP gösterir (Türkiye'deki sunucuya amazon.de "TRY" basar) → istekte `i18n-prefs`
 * çerezi pazaryerinin kendi para birimine sabitlenir.
 */
export const AMAZON_MARKETS: Record<string, { name: string; currency: string; lang: string }> = {
  "amazon.com": { name: "ABD", currency: "USD", lang: "en-US" },
  "amazon.ca": { name: "Kanada", currency: "CAD", lang: "en-CA" },
  "amazon.com.mx": { name: "Meksika", currency: "MXN", lang: "es-MX" },
  "amazon.com.br": { name: "Brezilya", currency: "BRL", lang: "pt-BR" },
  "amazon.co.uk": { name: "Birleşik Krallık", currency: "GBP", lang: "en-GB" },
  "amazon.ie": { name: "İrlanda", currency: "EUR", lang: "en-IE" },
  "amazon.de": { name: "Almanya", currency: "EUR", lang: "de-DE" },
  "amazon.fr": { name: "Fransa", currency: "EUR", lang: "fr-FR" },
  "amazon.it": { name: "İtalya", currency: "EUR", lang: "it-IT" },
  "amazon.es": { name: "İspanya", currency: "EUR", lang: "es-ES" },
  "amazon.nl": { name: "Hollanda", currency: "EUR", lang: "nl-NL" },
  "amazon.com.be": { name: "Belçika", currency: "EUR", lang: "fr-BE" },
  "amazon.se": { name: "İsveç", currency: "SEK", lang: "sv-SE" },
  "amazon.pl": { name: "Polonya", currency: "PLN", lang: "pl-PL" },
  "amazon.com.tr": { name: "Türkiye", currency: "TRY", lang: "tr-TR" },
  "amazon.ae": { name: "BAE", currency: "AED", lang: "en-AE" },
  "amazon.sa": { name: "Suudi Arabistan", currency: "SAR", lang: "en-SA" },
  "amazon.eg": { name: "Mısır", currency: "EGP", lang: "en-EG" },
  "amazon.in": { name: "Hindistan", currency: "INR", lang: "en-IN" },
  "amazon.co.jp": { name: "Japonya", currency: "JPY", lang: "ja-JP" },
  "amazon.sg": { name: "Singapur", currency: "SGD", lang: "en-SG" },
  "amazon.com.au": { name: "Avustralya", currency: "AUD", lang: "en-AU" },
  "amazon.co.za": { name: "Güney Afrika", currency: "ZAR", lang: "en-ZA" },
};

/** Amazon alan adı mı (amazon.com.mx, amazon.de, smile.amazon.com …)? www/smile/m önekleri atılır. */
export function amazonDomainOf(host: string): string | null {
  const h = host.toLowerCase().replace(/^(www|smile|m)\./, "");
  return AMAZON_MARKETS[h] || /^amazon\.(com\.)?[a-z]{2,3}$|^amazon\.co\.[a-z]{2}$/.test(h) ? h : null;
}

/** Linkten alan adı + ASIN. Kısa link (amzn.to / amzn.eu) çözülmeden ASIN içermez → null. */
export function parseAmazonUrl(raw: string): AmazonRef | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const domain = amazonDomainOf(u.hostname);
  if (!domain) return null;
  const m = u.pathname.match(ASIN_RE) ?? (u.searchParams.get("asin") ? [, u.searchParams.get("asin")!] : null);
  const asin = m?.[1]?.toUpperCase();
  return asin && /^[A-Z0-9]{10}$/.test(asin) ? { domain, asin } : null;
}

/** Liste sayfası mı (arama, kategori, çok satanlar, yeni çıkanlar, mağaza)? — içindeki ürünler toplu eklenir. */
export function isAmazonListingUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return false; }
  if (!amazonDomainOf(u.hostname) || parseAmazonUrl(raw)) return false;
  return /^\/(s|b|gp\/bestsellers|gp\/new-releases|gp\/movers-and-shakers|gp\/most-wished-for|zgbs|stores)(\/|$)/i.test(u.pathname) || u.searchParams.has("k") || u.searchParams.has("node");
}

/** Liste sayfası HTML'indeki ürün ASIN'leri (sayfa sırasıyla, tekil). Reklam (sponsorlu) sonuçları dahil değil. */
export function extractListingAsins(html: string, limit = 50): string[] {
  const $ = cheerio.load(html);
  const out: string[] = [];
  const add = (a: string | undefined) => { const x = (a ?? "").trim().toUpperCase(); if (/^[A-Z0-9]{10}$/.test(x) && !out.includes(x)) out.push(x); };
  $('[data-component-type="s-search-result"][data-asin]').each((_, el) => {
    if ($(el).find(".puis-sponsored-label-text, .s-sponsored-label-info-icon, [aria-label*='Sponsor']").length) return;
    add($(el).attr("data-asin"));
  });
  if (!out.length) {
    $("#gridItemRoot [data-asin], .p13n-gridRow [data-asin], [data-client-recs-list] [data-asin], .zg-grid-general-faceout [data-asin]").each((_, el) => add($(el).attr("data-asin")));
  }
  if (!out.length) {
    const re = /\/dp\/([A-Z0-9]{10})(?:[/?"']|$)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && out.length < limit * 2) add(m[1]);
  }
  return out.slice(0, limit);
}

export function isAmazonShortLink(raw: string): boolean {
  try { return /^(amzn\.(to|eu|asia|in|com)|a\.co)$/i.test(new URL(raw.trim()).hostname); } catch { return false; }
}

/** Kanonik ürün linki (+ varsa takip etiketi). Sitelerde "Amazon'da gör" bağlantısı bu olur. */
export function buildAmazonAffiliateUrl(ref: AmazonRef, tag?: string | null): string {
  const base = `https://www.${ref.domain}/dp/${ref.asin}`;
  return tag?.trim() ? `${base}?tag=${encodeURIComponent(tag.trim())}` : base;
}

/**
 * scrape.do Amazon ucu için pazaryeri kodu + teslimat posta kodu. Posta kodu ZIP düzeyindeki pazaryerlerinde gönderilir:
 * Amazon fiyatı/"öne çıkan teklifi" teslimat adresine göre gösterir (aksi halde yurt dışı IP'de fiyat kutusu boş gelebilir).
 * Ülke düzeyindekilerde (tr, br, au, mx …) kendi ülkesi zaten varsayılan → konum parametresi gönderilmez.
 */
const SCRAPEDO_GEO: Record<string, { geo: string; zip?: string }> = {
  "amazon.com": { geo: "us", zip: "10001" }, "amazon.ca": { geo: "ca", zip: "M5V 3L9" }, "amazon.co.uk": { geo: "gb", zip: "SW1A 1AA" },
  "amazon.de": { geo: "de", zip: "10115" }, "amazon.fr": { geo: "fr", zip: "75001" }, "amazon.it": { geo: "it", zip: "00118" },
  "amazon.es": { geo: "es", zip: "28001" }, "amazon.co.jp": { geo: "jp", zip: "100-0001" }, "amazon.in": { geo: "in", zip: "110001" },
  "amazon.ie": { geo: "ie", zip: "D02 AF30" }, "amazon.co.za": { geo: "za", zip: "2196" },
  "amazon.com.tr": { geo: "tr" }, "amazon.com.br": { geo: "br" }, "amazon.com.au": { geo: "au" }, "amazon.com.mx": { geo: "mx" },
  "amazon.nl": { geo: "nl" }, "amazon.com.be": { geo: "be" }, "amazon.pl": { geo: "pl" }, "amazon.se": { geo: "se" },
  "amazon.ae": { geo: "ae" }, "amazon.sa": { geo: "sa" }, "amazon.sg": { geo: "sg" }, "amazon.eg": { geo: "eg" },
};

/** scrape.do Amazon ham HTML isteği (1 kredi; super=residential 10 kredi). Desteklenmeyen pazaryerinde null.
 *  timeoutMs: scrape.do'nun kendi istek süresi sınırı (`timeout`, ms) — vermezsek kendi varsayılanıyla dakikalarca bekleyebilir. */
export function scrapeDoAmazonUrl(token: string, ref: AmazonRef, useSuper = false, pageUrl?: string, timeoutMs?: number): string | null {
  const g = SCRAPEDO_GEO[ref.domain];
  if (!g) return null;
  const q = new URLSearchParams({ token, url: pageUrl ?? `https://www.${ref.domain}/dp/${ref.asin}`, geocode: g.geo });
  if (g.zip) q.set("zipcode", g.zip);
  const cur = amazonMarketCurrency(ref.domain);
  if (cur) q.set("currency", cur);
  if (useSuper) q.set("super", "true");
  if (timeoutMs) q.set("timeout", String(Math.round(timeoutMs)));
  return `https://api.scrape.do/plugin/amazon/?${q.toString()}`;
}

/** Pazaryerinin iki harfli ülke kodu (SKU eki): amazon.co.uk → "GB". */
export function amazonCountryCode(domain: string): string {
  return (SCRAPEDO_GEO[domain]?.geo ?? domain.replace(/^amazon\./, "").replace(/\W/g, "")).toUpperCase();
}

/** Sunucudan doğrudan isteğe her zaman robot doğrulaması dönen pazaryerleri (kredi harcamamak için doğrudan scrape.do'ya). */
export const AMAZON_DIRECT_BLOCKED = new Set(["amazon.com", "amazon.ca", "amazon.com.mx", "amazon.com.br"]);

export function amazonMarketName(domain: string): string {
  return `Amazon ${AMAZON_MARKETS[domain]?.name ?? domain.replace(/^amazon\./, "").toUpperCase()}`;
}
export function amazonMarketCurrency(domain: string): string | null {
  return AMAZON_MARKETS[domain]?.currency ?? null;
}
export function amazonAcceptLanguage(domain: string): string {
  const l = AMAZON_MARKETS[domain]?.lang ?? "en-US";
  return `${l},${l.split("-")[0]};q=0.9,en;q=0.8`;
}
/** Para birimini pazaryerininkine sabitleyen çerez (Amazon "Currency Settings"). */
export function amazonRequestCookie(domain: string): string {
  const cur = amazonMarketCurrency(domain);
  return cur ? `i18n-prefs=${cur}` : "";
}

/** Arapça-Hint rakamlarını (٠-٩) ve Farsça rakamları ASCII'ye çevirir (amazon.ae/sa/eg Arapça sayfalar). */
export function asciiDigits(s: string): string {
  return s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/\u066B/g, ".").replace(/\u066C/g, ",");
}

/**
 * Amazon fiyat metni → sayı. "1.299,00 TL" / "$1,299.99" / "1 299,00 €" / "₹1,29,999.00" / "￥12,800".
 * Son ayraçtan sonra 1–2 hane varsa o ondalıktır, diğer ayraçlar binliktir.
 */
export function parseAmazonPrice(text: string | null | undefined): number | null {
  if (!text) return null;
  // Baş/sondaki ayraçlar para birimi kısaltmasından gelir ("ر.س", "kr.") → atılır.
  const s = asciiDigits(text).replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (!s || !/\d/.test(s)) return null;
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  let n: number;
  if (last >= 0 && s.length - last - 1 >= 1 && s.length - last - 1 <= 2) {
    n = parseFloat(s.slice(0, last).replace(/[.,]/g, "") + "." + s.slice(last + 1));
  } else {
    n = parseFloat(s.replace(/[.,]/g, ""));
  }
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Fiyat parçalarından sayı: .a-price-whole + .a-price-fraction (yerelden bağımsız; ayraç bazen BOŞ basılır). */
export function priceFromParts(whole: string, fraction: string): number | null {
  const w = asciiDigits(whole).replace(/\D/g, "");
  if (!w) return null;
  const f = asciiDigits(fraction).replace(/\D/g, "");
  const n = parseFloat(f ? `${w}.${f}` : w);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Fiyat metnindeki para birimi; açık işaret yoksa pazaryerinin para birimi. Çok anlamlı "$" pazaryerine göre çözülür
 * (amazon.com.mx'te "$" = MXN). Önce ISO kodu, sonra özgül simgeler (R$, S$, A$, C$, E£, zł, kr, ₹, ¥, £, €, TL).
 */
export function currencyOf(text: string | null | undefined, domain: string): string | null {
  const t = text ?? "";
  const iso = t.match(/\b(USD|CAD|MXN|BRL|GBP|EUR|SEK|PLN|TRY|AED|SAR|EGP|INR|JPY|SGD|AUD|ZAR)\b/);
  if (iso) return iso[1];
  if (/R\$/.test(t)) return "BRL";
  if (/S\$/.test(t)) return "SGD";
  if (/A\$|AU\$/.test(t)) return "AUD";
  if (/C\$|CA\$/.test(t)) return "CAD";
  if (/MX\$/.test(t)) return "MXN";
  if (/E£|ج\.م/.test(t)) return "EGP";
  if (/TL|₺/.test(t)) return "TRY";
  if (/€/.test(t)) return "EUR";
  if (/£/.test(t)) return "GBP";
  if (/₹/.test(t)) return "INR";
  if (/[¥￥]/.test(t)) return "JPY";
  if (/zł/.test(t)) return "PLN";
  if (/\bkr\b/.test(t)) return "SEK";
  if (/د\.إ/.test(t)) return "AED";
  if (/ر\.س/.test(t)) return "SAR";
  if (/\bR\s?\d/.test(t) && domain === "amazon.co.za") return "ZAR";
  return amazonMarketCurrency(domain) ?? (/\$/.test(t) ? "USD" : null);
}

/**
 * "5 yıldız üzerinden 3,8" / "4.5 out of 5 stars" / "4,5 von 5 Sternen" → puan. Dil sırası değiştiği için iki sayıdan
 * ölçek (5) OLMAYANI alınır; ikisi de 5 ise 5.
 */
export function parseRating(text: string | null | undefined): number | null {
  const nums = [...asciiDigits(text ?? "").matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => parseFloat(m[0].replace(",", ".")));
  if (!nums.length) return null;
  const n = nums.length >= 2 ? (nums.slice(0, 2).find((x) => x !== 5) ?? 5) : nums[0];
  return n >= 0 && n <= 5 ? n : null;
}

/** "12.345 değerlendirme" / "1,234 ratings" → 12345 (ayraçlar binlik). */
export function parseCount(text: string | null | undefined): number | null {
  const m = asciiDigits(text ?? "").match(/\d[\d.,\s]*/);
  if (!m) return null;
  const n = parseInt(m[0].replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

/** "Bir kişi bunu faydalı buldu" / "One person found this helpful" → 1; "12 kişi…" → 12. */
export function parseHelpful(text: string | null | undefined): number {
  const t = (text ?? "").trim();
  if (!t) return 0;
  const n = parseCount(t);
  // Rakamsız cümle her dilde "bir kişi faydalı buldu" demektir (One person / Eine Person / A una persona / Uma pessoa…).
  return n ?? 1;
}

/** Amazon görsel URL'indeki boyut ekini atıp tam çözünürlük döndürür: …/I/71abc._SY88_.jpg → …/I/71abc.jpg */
export function fullSizeImage(url: string): string {
  return url.replace(/\._[A-Za-z0-9,_\-]+_?\.(jpe?g|png|webp|gif)(\?.*)?$/i, ".$1");
}

/** Robot/captcha sayfası mı? (Amazon datacenter IP'lerine sık döner) */
export function isAmazonBlocked(html: string): boolean {
  return /\/errors\/validateCaptcha|captchacharacters|opfcaptcha|Robot Check|To discuss automated access to Amazon data|api-services-support@amazon\.com|Enter the characters you see below|Karakterleri aşağıda gördüğünüz şekilde girin/i.test(html);
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** "Şu anda mevcut değil" (pazaryeri dillerinde) — Amazon ürünü satmıyor / stok yok, tarih belirsiz. */
const UNAVAILABLE = /currently unavailable|şu anda mevcut değil|derzeit nicht verfügbar|actuellement indisponible|no disponible|non disponibile|niet beschikbaar|momenteel niet verkrijgbaar|obecnie niedostępny|inte tillgänglig|não disponível|indisponível|現在在庫切れ|غير متوفر حاليًا/i;

// Pazaryeri dillerinde sabit metinler (teknik bilgi tablosundan atılacak satırlar, "devamını oku", marka/üretici satırı).
const SPEC_SKIP = /müşteri yorumları|en çok satanlar|customer reviews|best sellers rank|kundenrezensionen|bestseller-rang|avis des clients|classement des meilleures ventes|recensioni dei clienti|posizione nella classifica|opiniones de (los )?clientes|clasificación en los más vendidos|avaliações de clientes|ranking dos mais vendidos|klantenrecensies|plaats in bestsellerlijst|opinie klientów|ranking najlepiej|kundrecensioner|placering i bästsäljarlistan|カスタマーレビュー|売れ筋ランキング|تقييمات العملاء|تصنيف الأكثر مبيع/i;
const READ_MORE = /\s*(Devamını oku|Read more|Weiterlesen|Mehr lesen|Lire la suite|En savoir plus|Leggi di più|Leer más|Ler mais|Lees meer|Czytaj więcej|Läs mer|続きを読む|もっと読む|اقرأ المزيد)\s*$/i;
const BRAND_KEYS = /^(marka|brand|marke|marque|marca|merk|märke|ブランド|ブランド名|العلامة التجارية)$/i;
const MAKER_KEYS = /^(üretici|manufacturer|hersteller|fabricant|produttore|fabricante|fabrikant|producent|tillverkare|メーカー|الشركة المصنعة)$/i;

// Ödenecek fiyat / liste fiyatı kutuları — öncelik sırasıyla. Genel ".a-price" YOK: sayfadaki öneri karuselleri başka
// ürünlerin fiyatını taşır ("19 Angebote ab 27,81 €").
const PAY_PRICE = [
  "#corePriceDisplay_desktop_feature_div .priceToPay", "#corePriceDisplay_desktop_feature_div .apexPriceToPay",
  "#corePrice_feature_div .a-price:not(.a-text-price)", "#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price)",
  "#corePrice_desktop .a-price:not(.a-text-price)", "#apex_desktop .a-price:not(.a-text-price)", "#tp_price_block_total_price_ww",
  "#price_inside_buybox", "#newBuyBoxPrice", "#priceblock_ourprice", "#priceblock_dealprice", "#kindle-price", "#price",
  "#tmmSwatches .a-button-selected .slot-price",
];
const LIST_PRICE = [
  "#corePriceDisplay_desktop_feature_div .basisPrice .a-price", "#corePrice_feature_div .a-text-price", "#corePrice_desktop .a-text-price",
  "#listPrice", "#priceblock_listprice",
];

/**
 * İlk dolu fiyat kutusu → sayı + para birimi metni. Önce .a-price-whole/.a-price-fraction parçaları (yerelden bağımsız;
 * Amazon bazen ondalık ayracını boş basar → "2781€"), yoksa görünmez .a-offscreen metni ya da kutunun düz metni.
 */
export function readPrice($: cheerio.CheerioAPI, selectors: string[]): { value: number | null; text: string } {
  for (const sel of selectors) {
    const el = $(sel).first();
    if (!el.length) continue;
    const priceEl = el.is(".a-price") ? el : el.find(".a-price").first();
    const scope = priceEl.length ? priceEl : el;
    const off = clean(scope.find(".a-offscreen").first().text()) || (priceEl.length ? "" : clean(el.text()).slice(0, 60));
    const sym = clean(scope.find(".a-price-symbol").first().text());
    const whole = scope.find(".a-price-whole").first();
    const value = (whole.length ? priceFromParts(whole.text(), scope.find(".a-price-fraction").first().text()) : null) ?? parseAmazonPrice(off);
    if (value != null) return { value, text: `${sym} ${off}`.trim() };
  }
  return { value: null, text: "" };
}

function extractImages($: cheerio.CheerioAPI, html: string): string[] {
  const out: string[] = [];
  const push = (u: string | null | undefined) => {
    if (!u || !/^https?:\/\//.test(u)) return;
    const f = fullSizeImage(u);
    if (!out.includes(f)) out.push(f);
  };
  // Ana varyantın galerisi: 'colorImages': { 'initial': [ {hiRes, large, ...}, ... ] }
  const m = html.match(/'colorImages'\s*:\s*\{\s*'initial'\s*:\s*(\[[\s\S]*?\])\s*\}\s*,/);
  if (m) {
    try {
      const arr = JSON.parse(m[1]) as { hiRes?: string | null; large?: string | null }[];
      for (const it of arr) push(it.hiRes || it.large);
    } catch { /* JSON bozuk → aşağıdaki yedekler */ }
  }
  if (!out.length) {
    const re = /"hiRes"\s*:\s*"(https:[^"]+)"/g;
    let x: RegExpExecArray | null;
    while ((x = re.exec(html)) && out.length < 30) push(x[1]);
  }
  if (!out.length) {
    const img = $("#landingImage, #imgBlkFront, #main-image").first();
    push(img.attr("data-old-hires"));
    const dyn = img.attr("data-a-dynamic-image");
    if (dyn) { try { Object.keys(JSON.parse(dyn)).forEach(push); } catch { /* yok say */ } }
    push(img.attr("src"));
  }
  return out.slice(0, 30);
}

function extractVideos(html: string): AffiliateVideo[] {
  const out: AffiliateVideo[] = [];
  const seen = new Set<string>();
  const re = /"(?:url|videoUrl)"\s*:\s*"(https:[^"]+?\.(?:mp4|m3u8)[^"]*)"/g;
  let x: RegExpExecArray | null;
  while ((x = re.exec(html)) && out.length < 20) {
    const url = x[1].replace(/\\\//g, "/");
    if (seen.has(url)) continue;
    seen.add(url);
    // Aynı video nesnesindeki başlık/kapak: eşleşmenin çevresindeki pencerede ara.
    const win = html.slice(Math.max(0, x.index - 1500), x.index + 1500);
    const title = win.match(/"title"\s*:\s*"([^"]{1,200})"/)?.[1];
    const thumb = win.match(/"(?:slateUrl|thumbUrl|thumb|thumbnailUrl)"\s*:\s*"(https:[^"]+)"/)?.[1];
    out.push({ url, ...(title ? { title: decodeJsonText(title) } : {}), ...(thumb ? { thumb: thumb.replace(/\\\//g, "/") } : {}) });
  }
  return out;
}

function decodeJsonText(s: string): string {
  try { return JSON.parse(`"${s}"`) as string; } catch { return s; }
}

function extractSpecs($: cheerio.CheerioAPI): AffiliateSpec[] {
  const out: AffiliateSpec[] = [];
  const seen = new Set<string>();
  const add = (name: string, value: string) => {
    const n = clean(name).replace(/[‎‏:‏‎]+/g, "").trim();
    const v = clean(value).replace(/[‎‏‏‎]+/g, "").trim();
    if (!n || !v || n.length > 80 || seen.has(n.toLowerCase())) return;
    if (SPEC_SKIP.test(n)) return;
    seen.add(n.toLowerCase());
    out.push({ name: n, value: v.slice(0, 500) });
  };
  $("#productDetails_techSpec_section_1 tr, #productDetails_techSpec_section_2 tr, #productDetails_detailBullets_sections1 tr, #technicalSpecifications_section_1 tr, #poExpander tr, #productOverview_feature_div tr")
    .each((_, tr) => add($(tr).find("th, td").first().text(), $(tr).find("td").last().text()));
  $("#detailBullets_feature_div li").each((_, li) => {
    const spans = $(li).find("span.a-list-item > span");
    if (spans.length >= 2) add($(spans[0]).text(), $(spans[1]).text());
  });
  return out.slice(0, 60);
}

interface RawFragment { text?: string; inertText?: string; semanticContent?: { content?: { text?: string } } }
const fragText = (f: { fragments?: RawFragment[] } | undefined) =>
  clean((f?.fragments ?? []).map((x) => x.inertText ?? x.text ?? x.semanticContent?.content?.text ?? "").join(""));

/**
 * "Müşteriler diyor ki / Customers say / Kunden sagen" AI özeti. Amazon bileşen verisini sayfaya base64 JSON yorumları
 * (`<!-- k-injected k+b64 … -->`) olarak gömer: MainView → başlıklar (duygu, değinme, özet, alıntılar), SummaryFragments → genel
 * özet. Gömülü veri yoksa görünen metne (`[data-testid="overall-summary"]`, eski `#product-summary`) düşülür.
 */
export function extractReviewInsights($: cheerio.CheerioAPI, html: string): AffiliateReviewInsights | null {
  let summary = "";
  let aspects: AffiliateInsightAspect[] = [];
  const re = /k\+b64 ([A-Za-z0-9+/=]{20,})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let d: { "k-component"?: string; "k-data"?: Record<string, unknown> };
    try { d = JSON.parse(Buffer.from(m[1], "base64").toString("utf8")); } catch { continue; }
    const comp = d["k-component"] ?? "";
    const data = d["k-data"];
    if (!data) continue;
    if (!summary && /^(SummaryFragments|FragmentTexts)/.test(comp)) summary = fragText(data as { fragments?: RawFragment[] });
    if (!aspects.length && /^MainView/.test(comp) && Array.isArray(data.aspectsFlattened)) {
      aspects = (data.aspectsFlattened as Record<string, unknown>[]).slice(0, 20).map((a) => ({
        label: clean(String(a.label ?? "")),
        sentiment: String(a.sentiment ?? ""),
        mentions: typeof a.mentions === "number" ? a.mentions : null,
        positive: typeof a.sentimentMentions === "number" ? a.sentimentMentions : null,
        percent: typeof a.mentionsPercentage === "number" ? a.mentionsPercentage : null,
        summary: clean(String(a.summary ?? "")),
        snippets: ((a.snippets as { text?: { fragments?: RawFragment[] } }[] | undefined) ?? []).map((sn) => fragText(sn.text)).filter(Boolean).slice(0, 6),
        images: ((a.images as unknown[] | undefined) ?? []).map((im) => (typeof im === "string" ? im : (im as { url?: string; src?: string })?.url ?? (im as { src?: string })?.src ?? ""))
          .filter((u) => /^https?:\/\//.test(u)).map(fullSizeImage).slice(0, 8),
      })).filter((a) => a.label);
    }
    if (summary && aspects.length) break;
  }
  if (!summary) summary = clean($('[data-testid="overall-summary"]').first().text() || $("#product-summary p").first().text());
  if (!aspects.length) {
    // Eski düzen: başlık düğmeleri (aria-describedby) — yalnız ad + duygu.
    $('[data-hook="cr-insights-widget-aspects"] button, #cr-product-insights-cards [data-hook="cr-insights-aspect"]').each((_, b) => {
      const label = clean($(b).text());
      if (label && !aspects.some((a) => a.label === label))
        aspects.push({ label, sentiment: /negative/i.test($(b).attr("class") ?? "") ? "negative" : "positive", mentions: null, positive: null, percent: null, summary: "", snippets: [], images: [] });
    });
  }
  return summary || aspects.length ? { summary: summary.slice(0, 4000), aspects } : null;
}

/** Sayfadaki yorumlar ([data-hook="review"]); ürün sayfası ve "tüm yorumlar" sayfasında aynı yapı. */
export function parseAmazonReviews(html: string): AffiliateReviewInput[] {
  const $ = cheerio.load(html);
  const out: AffiliateReviewInput[] = [];
  const seen = new Set<string>();
  $('[data-hook="review"]').each((i, el) => {
    const r = $(el);
    // Eski düzen: review-title / review-body; yeni (2026) düzen: reviewTitle / reviewRichContentContainer.
    // Öncelik sırası önemli: reviewText, reviewRichContentContainer'ın ATASI ve ekran okuyucu metinleri taşır.
    const bodySrc = ['[data-hook="review-body"]', '[data-hook="reviewRichContentContainer"]', '[data-hook="reviewText"]']
      .map((sel) => r.find(sel).first()).find((x) => x.length) ?? r.find("__none__");
    const body = bodySrc.clone();
    body.find("script, style, .a-hidden, .cr-translate-this-review-section, [data-hook='review-collapsed'] + a").remove();
    const bodyText = clean(body.text()).replace(READ_MORE, "");
    const titleEl = r.find('[data-hook="review-title"], [data-hook="reviewTitle"]').first().clone();
    titleEl.find(".a-icon-alt, .a-letter-space, i").remove();
    const title = clean(titleEl.text());
    const ratingText = r.find('[data-hook="review-star-rating"] .a-icon-alt, [data-hook="cmps-review-star-rating"] .a-icon-alt, i[class*="a-star-"] .a-icon-alt').first().text();
    const id = r.attr("id") || r.find("[id^='customer_review-']").attr("id")?.replace("customer_review-", "") || `${clean(r.find(".a-profile-name").first().text())}|${title}|${i}`;
    if (!bodyText && !title) return;
    if (seen.has(id)) return;
    seen.add(id);
    const images: string[] = [];
    r.find("img.review-image-tile, [data-hook='review-image-tile'] img, img[data-hook='review-image-tile'], .review-image-container img").each((_, img) => {
      const src = $(img).attr("data-src") || $(img).attr("src");
      if (src && /^https?:\/\//.test(src)) { const f = fullSizeImage(src); if (!images.includes(f)) images.push(f); }
    });
    out.push({
      externalId: id,
      author: clean(r.find(".a-profile-name").first().text()),
      rating: parseRating(ratingText),
      title,
      body: bodyText.slice(0, 8000),
      reviewDate: clean(r.find('[data-hook="review-date"]').first().text()),
      verified: r.find('[data-hook="avp-badge"], [data-hook="avp-badge-linkless"]').length > 0,
      helpfulVotes: parseHelpful(r.find('[data-hook="helpful-vote-statement"]').first().text()),
      images,
    });
  });
  return out;
}

export interface AmazonParseResult { data: AffiliateScrapeData | null; reviews: AffiliateReviewInput[]; asin: string | null }

/** Ürün sayfası HTML'i → ürün verisi + sayfadaki yorumlar. Başlık yoksa (yorum sayfası vb.) data = null. */
export function parseAmazonHtml(html: string, domain: string): AmazonParseResult {
  const $ = cheerio.load(html);
  const reviews = parseAmazonReviews(html);
  const asin = (
    $("#ASIN").attr("value") || $("input[name='ASIN']").attr("value") || $("[data-asin]").first().attr("data-asin")
    || html.match(/"(?:parentAsin|asin)"\s*:\s*"([A-Z0-9]{10})"/)?.[1] || ""
  ).toUpperCase() || null;
  const title = clean($("#productTitle").text() || $("#title").text());
  if (!title) return { data: null, reviews, asin };

  const pay = readPrice($, PAY_PRICE);
  const list = readPrice($, LIST_PRICE);
  const price = pay.value;
  const listPrice = list.value;

  // Kitaplarda byline yazar listesidir ("by James Clear (Author) Format: Paperback") → ilk yazar adı.
  const author = clean($("#bylineInfo .author a.a-link-normal, #bylineInfo .author a").first().text());
  const brandRaw = author || clean($("#bylineInfo").text())
    .replace(/^(Marka|Brand|Marke|Marque|Marca|Merk|Märke|ブランド|العلامة التجارية)\s*[:：]\s*/i, "")
    .replace(/^(Ziyaret edin|Visit the|Besuche den|Visiter la boutique(?: de)?|Visita lo Store di|Visita la tienda de|Visite a loja(?: da| do| de)?|Bezoek de|Odwiedź sklep|Besök|زيارة متجر)\s+/i, "")
    .replace(/\s+(Store['’]?(u|un)?|Mağazası\w*)\s+ziyaret edin$/i, "")
    .replace(/のストアを(表示|見る)$/, "")
    .replace(/[\s-]+(Store|Shop|Boutique|winkel|butiken|Mağazası.*)$/i, "")
    .trim() || null;
  const specBrand = (s: AffiliateSpec[]) =>
    s.find((x) => BRAND_KEYS.test(x.name))?.value ?? s.find((x) => MAKER_KEYS.test(x.name))?.value ?? null;
  const specs = extractSpecs($);

  const categoryPath: string[] = [];
  $("#wayfinding-breadcrumbs_feature_div li a, #wayfinding-breadcrumbs_container li a").each((_, a) => {
    const t = clean($(a).text());
    if (t && !categoryPath.includes(t)) categoryPath.push(t);
  });

  const features: string[] = [];
  $("#feature-bullets li span.a-list-item, #feature-bullets li").each((_, li) => {
    const t = clean($(li).text());
    if (t && t.length > 2 && !features.includes(t) && !features.some((f) => f.includes(t) || t.includes(f))) features.push(t);
  });

  const descEl = $("#productDescription").first().clone();
  descEl.find("script, style, noscript").remove();
  const aplus = $("#aplus_feature_div, #aplus").first().clone();
  // A+ içeriği <noscript> içinde ham <img> metni taşır → metne sızmasın; "Üreticiden" başlığı da atılır.
  aplus.find("script, style, noscript, img, h2").remove();
  const description = clean(descEl.text()) || clean(aplus.text()).replace(/^(Üreticiden|From the manufacturer|Vom Hersteller|Du fabricant|Dal produttore|Del fabricante|Do fabricante|Van de fabrikant|Od producenta|Från tillverkaren|メーカーによる説明)\s*/i, "").slice(0, 6000);

  return {
    asin,
    reviews,
    data: {
      title,
      price,
      listPrice: listPrice && price && listPrice > price ? listPrice : null,
      currency: currencyOf(pay.text || list.text, domain),
      rating: parseRating($("#acrPopover").attr("title") || $("#acrPopover .a-icon-alt").first().text() || $("[data-hook='rating-out-of-text']").first().text()),
      reviewCount: parseCount($("#acrCustomerReviewText").first().text() || $("[data-hook='total-review-count']").first().text()),
      availability: clean($("#availability .a-color-success, #availability .a-color-price, #availability .a-color-state, #availability span.a-size-medium").first().text()).slice(0, 120) || null,
      unavailable: $("#outOfStock").length > 0 || UNAVAILABLE.test(clean($("#availability").clone().find("script, style").remove().end().text())),
      rawBrand: specBrand(specs) ?? brandRaw,
      categoryPath,
      images: extractImages($, html),
      videos: extractVideos(html),
      features: features.slice(0, 15),
      specs,
      description: description.slice(0, 10000),
      reviewInsights: extractReviewInsights($, html),
    },
  };
}
