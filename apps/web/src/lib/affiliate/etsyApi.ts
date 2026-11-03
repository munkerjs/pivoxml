// Etsy Open API v3 istemcisi (ağ) + ürün toplama. HTML kazıma YOK: yalnız resmi uçlar
//   GET /v3/application/listings/{id}?includes=Images,Shop,Videos   (ilan)
//   GET /v3/application/listings/{id}/reviews                      (ilan yorumları; yalnız AI girdisi)
//   GET /v3/application/seller-taxonomy/nodes                      (kategori yolu; süreç içi 24 sa önbellek)
//   GET /v3/application/openapi-ping                               (bağlantı testi)
// Başlık `x-api-key: <keystring>:<shared secret>` (Etsy'nin güncel biçimi); 401/403'te eski biçim (yalnız keystring) denenir.
// fetch parametreli → birim testte sahte yanıtla denenir (canlı çağrı yok). Worker'dan da çağrılır: göreli import.
import {
  findOrCreateAffiliatePlatform, createAffiliateProduct, saveAffiliateScrape, ensureAffiliateCategoryPath, ensureAffiliateBrand,
  getAffiliateApiConfig, markAffiliateUnavailable, type AffiliateProductRow, type AffiliateScrapeStatus,
} from "@velocity/db";
import {
  ETSY_API, ETSY_DOMAIN, etsyApiKeyCandidates, etsyListingUrl, etsyTaxonomyPath, mapEtsyListing, mapEtsyReviews,
  type EtsyListingResponse, type EtsyReviewResponse, type EtsyTaxonomyNode, type EtsyRef,
} from "./etsy";
import type { ImportResult } from "./importProduct";

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: FetchFn = (url, init) => fetch(url, init);

export interface EtsyKeys { keystring: string | null; secret: string | null }

/** Hangi başlık biçiminin çalıştığı (keystring başına) — sonraki isteklerde önce o denenir. */
const keyFormat = new Map<string, number>();

export async function etsyGet(path: string, keys: EtsyKeys, fetchFn: FetchFn = defaultFetch): Promise<{ status: number; json: unknown }> {
  const cands = etsyApiKeyCandidates(keys.keystring ?? "", keys.secret);
  if (!cands.length) return { status: 0, json: { error: "Etsy API anahtarı (keystring) kayıtlı değil." } };
  const pref = keyFormat.get(keys.keystring ?? "") ?? 0;
  const order = pref && cands[pref] ? [cands[pref], ...cands.filter((_, i) => i !== pref)] : cands;
  let last: { status: number; json: unknown } = { status: 0, json: {} };
  for (const key of order) {
    const res = await fetchFn(`${ETSY_API}${path}`, { headers: { "x-api-key": key, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    const json = await res.json().catch(() => ({}));
    last = { status: res.status, json };
    if (res.status !== 401 && res.status !== 403) {
      keyFormat.set(keys.keystring ?? "", cands.indexOf(key));
      return last;
    }
  }
  return last;
}

const errText = (json: unknown) => {
  const j = (json ?? {}) as { error?: string; error_description?: string; message?: string };
  return String(j.error_description || j.error || j.message || "").slice(0, 300);
};

/** Bağlantı testi: openapi-ping → uygulama kimliği. */
export async function testEtsyConnection(keys: EtsyKeys, fetchFn: FetchFn = defaultFetch): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await etsyGet("/openapi-ping", keys, fetchFn);
    if (r.status === 0) return { ok: false, message: errText(r.json) };
    if (r.status === 200) return { ok: true, message: `Bağlantı başarılı (uygulama ${String((r.json as { application_id?: number }).application_id ?? "?")}).` };
    if (r.status === 401 || r.status === 403) return { ok: false, message: `Etsy anahtarı reddedildi (HTTP ${r.status})${errText(r.json) ? `: ${errText(r.json)}` : ""}. Keystring ve shared secret'ı kontrol edin; uygulamanın onaylı olması gerekir.` };
    return { ok: false, message: `Etsy HTTP ${r.status}${errText(r.json) ? `: ${errText(r.json)}` : ""}` };
  } catch (e) { return { ok: false, message: `Etsy'ye ulaşılamadı: ${(e as Error).message}` }; }
}

let taxonomyCache: { at: number; nodes: EtsyTaxonomyNode[] } | null = null;
async function sellerTaxonomy(keys: EtsyKeys, fetchFn: FetchFn): Promise<EtsyTaxonomyNode[]> {
  if (taxonomyCache && Date.now() - taxonomyCache.at < 24 * 3600_000) return taxonomyCache.nodes;
  const r = await etsyGet("/seller-taxonomy/nodes", keys, fetchFn);
  const nodes = r.status === 200 ? ((r.json as { results?: EtsyTaxonomyNode[] }).results ?? []) : [];
  if (nodes.length) taxonomyCache = { at: Date.now(), nodes };
  return nodes;
}

export interface EtsyFetchResult {
  ok: boolean; notFound?: boolean; error?: string;
  listing?: EtsyListingResponse; reviews?: EtsyReviewResponse[]; taxonomyPath?: string[];
}

/** İlan + yorumlar + kategori yolu. Yorum ve taksonomi en iyi çaba (başarısızsa ilan yine kaydedilir). */
export async function fetchEtsyListing(keys: EtsyKeys, listingId: string, fetchFn: FetchFn = defaultFetch): Promise<EtsyFetchResult> {
  if (!/^\d{4,15}$/.test(listingId)) return { ok: false, error: "Geçersiz Etsy ilan numarası." };
  try {
    const r = await etsyGet(`/listings/${listingId}?includes=Images,Shop,Videos`, keys, fetchFn);
    if (r.status === 0) return { ok: false, error: errText(r.json) };
    if (r.status === 404) return { ok: false, notFound: true, error: "Etsy ilanı bulunamadı (kaldırılmış olabilir)." };
    if (r.status === 401 || r.status === 403) return { ok: false, error: `Etsy anahtarı reddedildi (HTTP ${r.status}). Platformlar > Etsy'de anahtarı ve “Bağlantıyı test et”i kontrol edin.` };
    if (r.status === 429) return { ok: false, error: "Etsy istek sınırına takıldı; biraz sonra tekrar deneyin." };
    if (r.status !== 200) return { ok: false, error: `Etsy HTTP ${r.status}${errText(r.json) ? `: ${errText(r.json)}` : ""}` };
    const listing = r.json as EtsyListingResponse;
    if (!listing?.listing_id) return { ok: false, error: "Etsy yanıtında ilan yok." };
    let reviews: EtsyReviewResponse[] = [];
    try {
      const rv = await etsyGet(`/listings/${listingId}/reviews?limit=50`, keys, fetchFn);
      if (rv.status === 200) reviews = (rv.json as { results?: EtsyReviewResponse[] }).results ?? [];
    } catch { /* yorumlar isteğe bağlı */ }
    let taxonomyPath: string[] = [];
    try { taxonomyPath = etsyTaxonomyPath(await sellerTaxonomy(keys, fetchFn), listing.taxonomy_id); } catch { /* kategori isteğe bağlı */ }
    return { ok: true, listing, reviews, taxonomyPath };
  } catch (e) { return { ok: false, error: `Etsy'ye ulaşılamadı: ${(e as Error).message}` }; }
}

/** Kayıtlı Etsy ürününü API'den toplar ve yazar. İlan kalkmışsa (404 / satışta değil) unavailable işaretlenir. */
export async function scrapeEtsyProduct(tenantId: string, product: Pick<AffiliateProductRow, "id" | "externalId">, urlLocale: string | null = null): Promise<ImportResult> {
  const cfg = await getAffiliateApiConfig(tenantId);
  if (!cfg.etsy.keystring) {
    const error = "Etsy API anahtarı kayıtlı değil (Affiliate > Platformlar > Etsy).";
    await saveAffiliateScrape(tenantId, product.id, { data: null, reviews: [], status: "error", error });
    return { ok: false, id: product.id, status: "error", error, via: "api" };
  }
  const got = await fetchEtsyListing(cfg.etsy, product.externalId);
  if (!got.ok || !got.listing) {
    await saveAffiliateScrape(tenantId, product.id, { data: null, reviews: [], status: "error", error: got.error ?? "Etsy ilanı alınamadı." });
    if (got.notFound) await markAffiliateUnavailable(tenantId, product.id);
    return { ok: false, id: product.id, status: "error", error: got.error, via: "api" };
  }
  const { data } = mapEtsyListing(got.listing, { taxonomyPath: got.taxonomyPath, urlLocale });
  const [categoryId, brandId] = await Promise.all([
    ensureAffiliateCategoryPath(tenantId, data.categoryPath, "etsy"),
    data.rawBrand ? ensureAffiliateBrand(tenantId, data.rawBrand) : Promise.resolve(null),
  ]);
  const status: AffiliateScrapeStatus = data.images.length && data.title ? "ok" : "partial";
  const saved = await saveAffiliateScrape(tenantId, product.id, { data, reviews: mapEtsyReviews(got.reviews ?? []), status, error: null, categoryId, brandId });
  return { ok: true, id: product.id, status, title: data.title, via: "api", ...saved };
}

/** Etsy ilan linkiyle ürün ekler (varsa günceller). */
export async function importEtsyRef(tenantId: string, ref: EtsyRef): Promise<ImportResult> {
  const platform = await findOrCreateAffiliatePlatform(tenantId, "etsy", ETSY_DOMAIN, "Etsy");
  const { id, created } = await createAffiliateProduct(tenantId, {
    marketplace: ETSY_DOMAIN, externalId: ref.listingId, sourceUrl: etsyListingUrl(ref.listingId), platformId: platform?.id ?? null,
  });
  return { ...(await scrapeEtsyProduct(tenantId, { id, externalId: ref.listingId }, ref.locale)), created };
}
