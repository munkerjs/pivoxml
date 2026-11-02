// Affiliate ürün içe aktarma: link → (kısa link çözümü) → platform bul/aç → ürün kaydı → Amazon sayfasını çek →
// ayrıştır → kategori yolu + marka → kaydet. Amazon sunucu IP'lerine sık robot doğrulaması döner; o zaman ürün
// "blocked" kalır ve kullanıcı sayfanın HTML'ini (tarayıcıdan kaydedip) yükleyerek aynı ayrıştırıcıyla tamamlar.
// Worker'dan da çağrılabilsin diye göreli import.
import {
  findOrCreateAffiliatePlatform, createAffiliateProduct, saveAffiliateScrape, ensureAffiliateCategoryPath, ensureAffiliateBrand,
  getAffiliateProduct, type AffiliateScrapeStatus,
} from "@velocity/db";
import { safeFetch } from "../safeFetch";
import {
  parseAmazonUrl, isAmazonShortLink, amazonMarketName, amazonAcceptLanguage, amazonRequestCookie, isAmazonBlocked, parseAmazonHtml, type AmazonRef,
} from "./amazon";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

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

async function fetchAmazonHtml(ref: AmazonRef): Promise<{ html?: string; error?: string; blocked?: boolean }> {
  const url = `https://www.${ref.domain}/dp/${ref.asin}`;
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
      return { html };
    }
    return { error: "Sayfa alınamadı." };
  } catch (e) { return { error: (e as Error).message }; }
}

export interface ImportResult {
  ok: boolean; id?: string; created?: boolean; status?: AffiliateScrapeStatus; title?: string;
  reviewsAdded?: number; reviewsTotal?: number; error?: string;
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
  const platform = await findOrCreateAffiliatePlatform(tenantId, "amazon", ref.domain, amazonMarketName(ref.domain));
  const { id, created } = await createAffiliateProduct(tenantId, {
    marketplace: ref.domain, externalId: ref.asin, sourceUrl: `https://www.${ref.domain}/dp/${ref.asin}`, platformId: platform?.id ?? null,
  });
  return { ...(await scrapeAffiliateProduct(tenantId, id)), created };
}

/** Kayıtlı ürünün sayfasını yeniden çeker. */
export async function scrapeAffiliateProduct(tenantId: string, productId: string): Promise<ImportResult> {
  const d = await getAffiliateProduct(tenantId, productId);
  if (!d) return { ok: false, error: "Ürün bulunamadı." };
  const ref = { domain: d.product.marketplace, asin: d.product.externalId };
  const got = await fetchAmazonHtml(ref);
  if (!got.html) {
    const status: AffiliateScrapeStatus = got.blocked ? "blocked" : "error";
    await saveAffiliateScrape(tenantId, productId, { data: null, reviews: [], status, error: got.error ?? "Sayfa alınamadı." });
    return { ok: false, id: productId, status, error: got.error };
  }
  return applyAmazonHtml(tenantId, productId, ref.domain, got.html, ref.asin);
}
