// Affiliate ürün içe aktarma: link → (kısa link çözümü) → platform bul/aç → ürün kaydı → Amazon sayfasını çek →
// ayrıştır → kategori yolu + marka → kaydet. Amazon sunucu IP'lerine sık robot doğrulaması döner; o zaman ürün
// "blocked" kalır ve kullanıcı sayfanın HTML'ini (tarayıcıdan kaydedip) yükleyerek aynı ayrıştırıcıyla tamamlar.
// Etsy / eBay (0192): sayfa ÇEKİLMEZ, yalnız resmi API (etsyApi.ts / ebayApi.ts); `importAffiliateUrl` linkin platformuna yönlendirir,
// `scrapeAffiliateProduct` (yeniden topla + gece tazelemesi) ürünün platformuna göre doğru kaynağı çağırır.
// Worker'dan da çağrılabilsin diye göreli import.
import {
  findOrCreateAffiliatePlatform, createAffiliateProduct, saveAffiliateScrape, ensureAffiliateCategoryPath, ensureAffiliateBrand,
  getAffiliateProduct, getAffiliateScraperConfig, addAffiliateScrapeUsage, markAffiliateUnavailable, type AffiliateScrapeStatus, type AffiliateScraperConfig,
} from "@velocity/db";
import { safeFetch } from "../safeFetch";
import {
  parseAmazonUrl, isAmazonShortLink, amazonMarketName, amazonAcceptLanguage, amazonRequestCookie, isAmazonBlocked, parseAmazonHtml,
  scrapeDoAmazonUrl, AMAZON_DIRECT_BLOCKED, amazonDomainOf, isAmazonListingUrl, extractListingAsins, type AmazonRef,
} from "./amazon";
import { parseEtsyUrl, isEtsyShortLink, type EtsyRef } from "./etsy";
import { parseEbayUrl, isEbayShortLink, type EbayRef } from "./ebay";
import { importEtsyRef, scrapeEtsyProduct } from "./etsyApi";
import { importEbayRef, scrapeEbayProduct } from "./ebayApi";
import { affiliateKindOf } from "./links";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

/** Kısa linkin yönlendirdiği son adres (yalnız yönlendirme izlenir; sayfa içeriği okunmaz). */
async function followShortLink(raw: string): Promise<string | null> {
  try {
    const res = await safeFetch(raw.trim(), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    void res.body?.cancel();
    return res.url || null;
  } catch { return null; }
}

export type AffiliateLinkRef = { kind: "amazon"; ref: AmazonRef } | { kind: "etsy"; ref: EtsyRef } | { kind: "ebay"; ref: EbayRef };

/** Link → platform referansı (Amazon / Etsy / eBay); kısa linkler (amzn.to, a.co, etsy.me, ebay.us) çözülür. */
export async function resolveAffiliateLink(raw: string): Promise<AffiliateLinkRef | null> {
  const direct = (u: string): AffiliateLinkRef | null => {
    const a = parseAmazonUrl(u); if (a) return { kind: "amazon", ref: a };
    const e = parseEtsyUrl(u); if (e) return { kind: "etsy", ref: e };
    const b = parseEbayUrl(u); if (b) return { kind: "ebay", ref: b };
    return null;
  };
  const d = direct(raw);
  if (d) return d;
  if (!isAmazonShortLink(raw) && !isEtsyShortLink(raw) && !isEbayShortLink(raw)) return null;
  const final = await followShortLink(raw);
  return final ? direct(final) : null;
}

/** Hangi platformun linki (ağsız tahmin; kısa link de sayılır) — aksiyonların ön denetimleri için. */
export function affiliateLinkKind(raw: string): "amazon" | "etsy" | "ebay" | null {
  if (parseAmazonUrl(raw) || isAmazonShortLink(raw) || isAmazonListingUrl(raw)) return "amazon";
  if (parseEtsyUrl(raw) || isEtsyShortLink(raw)) return "etsy";
  if (parseEbayUrl(raw) || isEbayShortLink(raw)) return "ebay";
  return null;
}

/** Herhangi bir desteklenen platform linkiyle ürün ekler (varsa günceller). */
export async function importAffiliateUrl(tenantId: string, rawUrl: string): Promise<ImportResult> {
  const r = await resolveAffiliateLink(rawUrl);
  if (!r) return { ok: false, error: "Desteklenen bir ürün linki değil (Amazon …/dp/ASIN, Etsy …/listing/<no>, eBay …/itm/<no>)." };
  if (r.kind === "etsy") return importEtsyRef(tenantId, r.ref);
  if (r.kind === "ebay") return importEbayRef(tenantId, r.ref);
  return importAmazonRef(tenantId, r.ref);
}

/** Linki Amazon referansına çevirir; kısa linkleri (amzn.to / a.co) yönlendirmeyi izleyerek çözer. */
export async function resolveAmazonLink(raw: string): Promise<AmazonRef | null> {
  const direct = parseAmazonUrl(raw);
  if (direct || !isAmazonShortLink(raw)) return direct;
  try {
    const res = await safeFetch(raw.trim(), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    void res.body?.cancel();
    return parseAmazonUrl(res.url);
  } catch { return null; }
}

type Fetched = { html?: string; error?: string; blocked?: boolean; via?: "direct" | "scrapedo" };

/**
 * Sayfayı getirir. scrape.do anahtarı varsa:
 *  - mode "always" ya da sunucuya hep robot doğrulaması dönen pazaryeri (ABD/Kanada/Meksika/Brezilya) → doğrudan scrape.do,
 *  - diğerlerinde önce ücretsiz doğrudan istek; robot doğrulaması/hata ya da fiyat kutusu boşsa (yurt dışı teslimat) → scrape.do.
 */
async function fetchAmazonPage(tenantId: string, ref: AmazonRef, cfg: AffiliateScraperConfig): Promise<Fetched> {
  if (cfg.token && (cfg.mode === "always" || AMAZON_DIRECT_BLOCKED.has(ref.domain))) return fetchViaScrapeDo(tenantId, ref, cfg);
  const direct = await fetchDirect(ref);
  if (!cfg.token || direct.error === "Ürün sayfası bulunamadı (404).") return direct;
  if (!direct.html) return fetchViaScrapeDo(tenantId, ref, cfg);
  const parsed = parseAmazonHtml(direct.html, ref.domain);
  if (parsed.data && parsed.data.price == null) {
    const viaApi = await fetchViaScrapeDo(tenantId, ref, cfg);
    return viaApi.html ? viaApi : direct; // scrape.do da başarısızsa eldeki (fiyatsız) sayfayla devam
  }
  return direct;
}

/** scrape.do'nun geçici hataları (502 "amazon session client timeout", 503, 504): bir kez daha denenir. */
const SCRAPEDO_RETRY = new Set([502, 503, 504]);
/** Liste/arama sayfası: scrape.do'ya süre sınırı ver (yoksa 2–3 dk bekleyip 502 dönebiliyor) — 2 deneme ≈ en çok ~2 dk. */
const LIST_SCRAPEDO_TIMEOUT_MS = 45_000;

async function fetchViaScrapeDo(tenantId: string, ref: AmazonRef, cfg: AffiliateScraperConfig, pageUrl?: string): Promise<Fetched> {
  const remoteTimeout = pageUrl ? LIST_SCRAPEDO_TIMEOUT_MS : undefined;
  const url = cfg.token ? scrapeDoAmazonUrl(cfg.token, ref, cfg.useSuper, pageUrl, remoteTimeout) : null;
  if (!url) return { error: "Bu Amazon pazaryeri scrape.do tarafından desteklenmiyor." };
  const abortMs = remoteTimeout ? remoteTimeout + 15_000 : 90_000;
  let last: Fetched = { error: "scrape.do yanıt vermedi.", via: "scrapedo" };
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1500));
    let res: Response;
    let body: string;
    try {
      res = await safeFetch(url, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(abortMs) });
      body = await res.text();
    } catch (e) {
      const err = e as Error;
      const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
      last = { error: timedOut ? `scrape.do ${Math.round(abortMs / 1000)} sn içinde yanıt vermedi; biraz sonra tekrar deneyin.` : `scrape.do: ${err.message}`, via: "scrapedo" };
      continue; // ağ hatası / zaman aşımı: bir kez daha
    }
    // scrape.do yalnız başarılı yanıtları (2xx/400/404/410) ücretlendirir — sayaç da öyle.
    if (res.ok || [400, 404, 410].includes(res.status)) await addAffiliateScrapeUsage(tenantId, cfg.useSuper ? 10 : 1).catch(() => {});
    if (res.status === 401 || res.status === 403) return { error: "scrape.do anahtarı geçersiz ya da aylık kredi bitti.", via: "scrapedo" };
    if (res.status === 429) return { error: "scrape.do istek sınırına takıldı; biraz sonra tekrar deneyin.", via: "scrapedo" };
    if (res.status === 404) return { error: "Ürün sayfası bulunamadı (404).", via: "scrapedo" };
    if (!res.ok) {
      let msg = body.slice(0, 200);
      try { const j = JSON.parse(body) as { message?: string; error?: string }; msg = j.message || j.error || msg; } catch { /* düz metin */ }
      last = SCRAPEDO_RETRY.has(res.status)
        ? { error: `scrape.do Amazon oturumu zaman aşımına uğradı (HTTP ${res.status}, iki deneme); biraz sonra tekrar deneyin.`, via: "scrapedo" }
        : { error: `scrape.do HTTP ${res.status}: ${msg}`, via: "scrapedo" };
      if (SCRAPEDO_RETRY.has(res.status)) continue;
      return last;
    }
    if (isAmazonBlocked(body)) {
      return { blocked: true, via: "scrapedo", error: cfg.useSuper ? "scrape.do üzerinden de robot doğrulaması geldi." : "scrape.do üzerinden de robot doğrulaması geldi; ayarlardan residential proxy'yi açmayı deneyin." };
    }
    return { html: body, via: "scrapedo" };
  }
  return last;
}

async function fetchDirect(ref: AmazonRef, pageUrl?: string): Promise<Fetched> {
  const url = pageUrl ?? `https://www.${ref.domain}/dp/${ref.asin}`;
  const headers: Record<string, string> = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": amazonAcceptLanguage(ref.domain),
    "Cache-Control": "no-cache",
  };
  // Fiyat pazaryerinin kendi para biriminde gelsin (yoksa Amazon sunucu IP'sine göre çevirir: amazon.de → TRY).
  const cookie = amazonRequestCookie(ref.domain);
  if (cookie) headers.Cookie = cookie;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await safeFetch(url, { headers, signal: AbortSignal.timeout(20000) });
      const html = await res.text();
      if (isAmazonBlocked(html)) return { blocked: true, error: "Amazon robot doğrulaması istedi (sunucu IP'si engellendi)." };
      // 503 çoğu zaman anlık hız sınırı: bir kez kısa bekleyip tekrar dene.
      if ((res.status === 503 || res.status === 202) && attempt === 0) { await new Promise((r) => setTimeout(r, 2500)); continue; }
      if (res.status === 503 || res.status === 202) return { blocked: true, error: `Amazon geçici olarak yanıt vermedi (HTTP ${res.status}).` };
      if (res.status === 404) return { error: "Ürün sayfası bulunamadı (404)." };
      if (!res.ok) return { error: `Amazon HTTP ${res.status}` };
      return { html, via: "direct" };
    }
    return { error: "Sayfa alınamadı." };
  } catch (e) { return { error: (e as Error).message }; }
}

export interface ImportResult {
  ok: boolean; id?: string; created?: boolean; status?: AffiliateScrapeStatus; title?: string;
  reviewsAdded?: number; reviewsTotal?: number; error?: string; via?: "direct" | "scrapedo" | "html" | "api";
}

/** HTML'i ayrıştırıp ürüne yazar (çekilen sayfa ya da kullanıcının yüklediği HTML). */
export async function applyAmazonHtml(tenantId: string, productId: string, domain: string, html: string, expectedAsin: string | null): Promise<ImportResult> {
  if (isAmazonBlocked(html)) {
    await saveAffiliateScrape(tenantId, productId, { data: null, reviews: [], status: "blocked", error: "Yüklenen HTML bir robot doğrulama sayfası." });
    return { ok: false, id: productId, status: "blocked", error: "Yüklenen HTML bir robot doğrulama sayfası; ürün sayfasını tarayıcıda açıp tekrar kaydedin." };
  }
  const parsed = parseAmazonHtml(html, domain);
  if (expectedAsin && parsed.asin && parsed.data && parsed.asin !== expectedAsin) {
    // Varyant sayfası farklı ASIN gösterebilir; başka ürünün HTML'i ise yazma.
    const sameFamily = html.includes(expectedAsin);
    if (!sameFamily) return { ok: false, id: productId, error: `HTML başka bir ürüne ait (ASIN ${parsed.asin}, beklenen ${expectedAsin}).` };
  }
  if (!parsed.data && !parsed.reviews.length) {
    await saveAffiliateScrape(tenantId, productId, { data: null, reviews: [], status: "error", error: "Sayfada ürün bilgisi ya da yorum bulunamadı." });
    return { ok: false, id: productId, status: "error", error: "Sayfada ürün bilgisi ya da yorum bulunamadı." };
  }
  const [categoryId, brandId] = parsed.data
    ? await Promise.all([ensureAffiliateCategoryPath(tenantId, parsed.data.categoryPath), parsed.data.rawBrand ? ensureAffiliateBrand(tenantId, parsed.data.rawBrand) : Promise.resolve(null)])
    : [null, null];
  // Ürün sayfası birkaç öne çıkan yorum taşır; tümü için yorum sayfası HTML'i yüklenir → "partial".
  const status: AffiliateScrapeStatus = parsed.data ? (parsed.data.images.length && parsed.data.price != null ? "ok" : "partial") : "ok";
  const saved = await saveAffiliateScrape(tenantId, productId, { data: parsed.data, reviews: parsed.reviews, status, error: null, categoryId, brandId });
  return { ok: true, id: productId, status, title: parsed.data?.title, ...saved };
}

/** Link ile ürün ekler (varsa günceller) ve sayfayı çekmeyi dener. */
export async function importAmazonLink(tenantId: string, rawUrl: string): Promise<ImportResult> {
  const ref = await resolveAmazonLink(rawUrl);
  if (!ref) return { ok: false, error: "Geçerli bir Amazon ürün linki değil (…/dp/ASIN biçiminde olmalı)." };
  return importAmazonRef(tenantId, ref);
}

async function importAmazonRef(tenantId: string, ref: AmazonRef): Promise<ImportResult> {
  const platform = await findOrCreateAffiliatePlatform(tenantId, "amazon", ref.domain, amazonMarketName(ref.domain));
  const { id, created } = await createAffiliateProduct(tenantId, {
    marketplace: ref.domain, externalId: ref.asin, sourceUrl: `https://www.${ref.domain}/dp/${ref.asin}`, platformId: platform?.id ?? null,
  });
  return { ...(await scrapeAffiliateProduct(tenantId, id)), created };
}

/** Kayıtlı ürünü kaynağından yeniden toplar: Amazon sayfası; Etsy / eBay resmi API. */
export async function scrapeAffiliateProduct(tenantId: string, productId: string): Promise<ImportResult> {
  const d = await getAffiliateProduct(tenantId, productId);
  if (!d) return { ok: false, error: "Ürün bulunamadı." };
  const kind = affiliateKindOf(d.product.marketplace);
  if (kind === "etsy") return scrapeEtsyProduct(tenantId, d.product);
  if (kind === "ebay") return scrapeEbayProduct(tenantId, d.product);
  const ref = { domain: d.product.marketplace, asin: d.product.externalId };
  const got = await fetchAmazonPage(tenantId, ref, await getAffiliateScraperConfig(tenantId));
  if (!got.html) {
    const status: AffiliateScrapeStatus = got.blocked ? "blocked" : "error";
    await saveAffiliateScrape(tenantId, productId, { data: null, reviews: [], status, error: got.error ?? "Sayfa alınamadı." });
    // Amazon'da sayfa yok → ürün kaldırılmış: sitede "mevcut değil" uyarısı için işaretle.
    if (got.error === "Ürün sayfası bulunamadı (404).") await markAffiliateUnavailable(tenantId, productId);
    return { ok: false, id: productId, status, error: got.error, via: got.via };
  }
  return { ...(await applyAmazonHtml(tenantId, productId, ref.domain, got.html, ref.asin)), via: got.via };
}

/**
 * Liste sayfası (arama, kategori, çok satanlar…) → içindeki ürün linkleri (sponsorlu hariç, en çok `max`). Ürünler ayrıca
 * tek tek eklenir (istemci döngüsü; her ürün ayrı istek). scrape.do varsa engelli pazaryerlerinde ve engelde onunla çekilir.
 */
/** Amazon liste sayfası (arama / kategori / çok satanlar / trend listeleri) HTML'i: ürün sayfasıyla aynı strateji
 *  (ABD/Kanada/Meksika/Brezilya ya da "always" → scrape.do; diğerleri önce ücretsiz doğrudan istek, olmazsa scrape.do). */
export async function fetchAmazonListPage(tenantId: string, domain: string, pathAndQuery: string): Promise<Fetched> {
  const ref = { domain, asin: "" };
  const pageUrl = `https://www.${domain}${pathAndQuery}`;
  const cfg = await getAffiliateScraperConfig(tenantId);
  if (cfg.token && (cfg.mode === "always" || AMAZON_DIRECT_BLOCKED.has(domain))) return fetchViaScrapeDo(tenantId, ref, cfg, pageUrl);
  const got = await fetchDirect(ref, pageUrl);
  if (!got.html && cfg.token) return fetchViaScrapeDo(tenantId, ref, cfg, pageUrl);
  if (!got.html && !cfg.token && AMAZON_DIRECT_BLOCKED.has(domain)) return { blocked: true, error: "Bu pazaryeri sunucu isteklerine robot doğrulaması döndürüyor; Platformlar'dan scrape.do anahtarı ekleyin." };
  return got;
}

export async function expandAmazonListing(tenantId: string, rawUrl: string, max: number): Promise<{ ok: boolean; links?: string[]; error?: string }> {
  if (!isAmazonListingUrl(rawUrl)) return { ok: false, error: "Amazon arama / kategori / çok satanlar linki değil." };
  const u = new URL(rawUrl.trim());
  const domain = amazonDomainOf(u.hostname)!;
  const got = await fetchAmazonListPage(tenantId, domain, `${u.pathname}${u.search}`);
  if (!got.html) return { ok: false, error: got.error ?? "Liste sayfası alınamadı." };
  const asins = extractListingAsins(got.html, Math.max(1, Math.min(50, max)));
  if (!asins.length) return { ok: false, error: "Sayfada ürün bulunamadı." };
  return { ok: true, links: asins.map((a) => `https://www.${domain}/dp/${a}`) };
}
