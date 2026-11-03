// eBay Browse API istemcisi (ağ) + ürün toplama. HTML kazıma YOK: yalnız resmi uçlar
//   POST /identity/v1/oauth2/token (client credentials, scope https://api.ebay.com/oauth/api_scope; token süreç içinde önbellekli)
//   GET  /buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=…[&legacy_variation_id=…]
//   GET  /buy/browse/v1/item/get_items_by_item_group?item_group_id=…   (çok varyasyonlu ilan, hata 11006)
// Başlıklar: X-EBAY-C-MARKETPLACE-ID (ilanın pazarı; bilinmiyorsa ayardaki pazar, varsayılan EBAY_US) ve
// X-EBAY-C-ENDUSERCTX: affiliateCampaignId=<EPN kampanya no> → yanıtta itemAffiliateWebUrl.
// fetch parametreli → birim testte sahte yanıtla denenir (canlı çağrı yok). Worker'dan da çağrılır: göreli import.
import { createHash } from "node:crypto";
import {
  findOrCreateAffiliatePlatform, createAffiliateProduct, saveAffiliateScrape, ensureAffiliateCategoryPath, ensureAffiliateBrand,
  getAffiliateApiConfig, markAffiliateUnavailable, type AffiliateProductRow, type AffiliateScrapeStatus,
} from "@velocity/db";
import {
  EBAY_API, EBAY_OAUTH_SCOPE, EBAY_MARKETS, EBAY_ERR_ITEM_GROUP, ebayErrorId, ebayErrorMessage, ebayItemUrl, ebayMarketForDomain,
  ebayMarketName, mapEbayItem, pickEbayGroupItem, type EbayItemResponse, type EbayItemGroupResponse, type EbayRef,
} from "./ebay";
import type { ImportResult } from "./importProduct";

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: FetchFn = (url, init) => fetch(url, init);

export interface EbayKeys { clientId: string; clientSecret: string | null; campaignId: string; marketplace: string }

/** Uygulama token'ı önbelleği (client id + gizli anahtarın özeti → token, bitiş). Süre dolmadan 60 sn önce yenilenir. */
const tokenCache = new Map<string, { token: string; exp: number }>();
const cacheKey = (k: EbayKeys) => createHash("sha256").update(`${k.clientId}:${k.clientSecret ?? ""}`).digest("hex").slice(0, 32);

export function clearEbayTokenCache(): void { tokenCache.clear(); }

export async function ebayAppToken(keys: EbayKeys, fetchFn: FetchFn = defaultFetch, now = Date.now()): Promise<{ token?: string; error?: string }> {
  if (!keys.clientId || !keys.clientSecret) return { error: "eBay client id / client secret kayıtlı değil (Affiliate > Platformlar > eBay)." };
  const key = cacheKey(keys);
  const hit = tokenCache.get(key);
  if (hit && hit.exp - 60_000 > now) return { token: hit.token };
  const res = await fetchFn(`${EBAY_API}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keys.clientId}:${keys.clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: `grant_type=client_credentials&scope=${encodeURIComponent(EBAY_OAUTH_SCOPE)}`,
    signal: AbortSignal.timeout(20000),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    return { error: `eBay kimlik doğrulaması başarısız (HTTP ${res.status})${json.error_description || json.error ? `: ${json.error_description || json.error}` : ""}.` };
  }
  tokenCache.set(key, { token: json.access_token, exp: now + Math.max(300, Number(json.expires_in) || 7200) * 1000 });
  return { token: json.access_token };
}

export async function testEbayConnection(keys: EbayKeys, fetchFn: FetchFn = defaultFetch): Promise<{ ok: boolean; message: string }> {
  try {
    tokenCache.delete(cacheKey(keys));
    const t = await ebayAppToken(keys, fetchFn);
    if (!t.token) return { ok: false, message: t.error ?? "eBay token alınamadı." };
    return { ok: true, message: `Bağlantı başarılı (${ebayMarketName(keys.marketplace)}).${keys.campaignId ? "" : " EPN kampanya numarası girilmedi; bağlantılar ortaklıksız olur."}` };
  } catch (e) { return { ok: false, message: `eBay'e ulaşılamadı: ${(e as Error).message}` }; }
}

export interface EbayFetchResult { ok: boolean; notFound?: boolean; error?: string; item?: EbayItemResponse; description?: string | null }

/** İlanı okur: 401'de token bir kez yenilenir; çok varyasyonlu ilanda (11006) grup ucu kullanılır. */
export async function fetchEbayItem(keys: EbayKeys, ref: { itemId: string; variationId?: string | null }, marketId: string, fetchFn: FetchFn = defaultFetch): Promise<EbayFetchResult> {
  if (!/^\d{9,15}$/.test(ref.itemId)) return { ok: false, error: "Geçersiz eBay ilan numarası." };
  try {
    const get = async (path: string, retry = true): Promise<{ status: number; json: unknown }> => {
      const t = await ebayAppToken(keys, fetchFn);
      if (!t.token) return { status: 0, json: { errors: [{ message: t.error }] } };
      const headers: Record<string, string> = {
        Authorization: `Bearer ${t.token}`, Accept: "application/json", "X-EBAY-C-MARKETPLACE-ID": marketId,
      };
      if (keys.campaignId) headers["X-EBAY-C-ENDUSERCTX"] = `affiliateCampaignId=${keys.campaignId}`;
      const res = await fetchFn(`${EBAY_API}${path}`, { headers, signal: AbortSignal.timeout(20000) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401 && retry) { tokenCache.delete(cacheKey(keys)); return get(path, false); }
      return { status: res.status, json };
    };
    const q = `legacy_item_id=${ref.itemId}${ref.variationId ? `&legacy_variation_id=${ref.variationId}` : ""}`;
    const r = await get(`/buy/browse/v1/item/get_item_by_legacy_id?${q}`);
    if (r.status === 0) return { ok: false, error: ebayErrorMessage(r.json) };
    if (r.status === 200) return { ok: true, item: r.json as EbayItemResponse, description: (r.json as EbayItemResponse).description ?? null };
    if (ebayErrorId(r.json) === EBAY_ERR_ITEM_GROUP) {
      const g = await get(`/buy/browse/v1/item/get_items_by_item_group?item_group_id=${ref.itemId}`);
      if (g.status === 200) {
        const { item, description } = pickEbayGroupItem(g.json as EbayItemGroupResponse);
        if (item) return { ok: true, item, description };
      }
      if (g.status === 404) return { ok: false, notFound: true, error: "eBay ilanı bulunamadı ya da sona ermiş." };
      return { ok: false, error: `eBay HTTP ${g.status}${ebayErrorMessage(g.json) ? `: ${ebayErrorMessage(g.json)}` : ""}` };
    }
    if (r.status === 404) return { ok: false, notFound: true, error: "eBay ilanı bulunamadı ya da sona ermiş." };
    if (r.status === 429) return { ok: false, error: "eBay istek sınırına takıldı; biraz sonra tekrar deneyin." };
    if (r.status === 401 || r.status === 403) return { ok: false, error: `eBay isteği reddedildi (HTTP ${r.status}). Platformlar > eBay'de anahtarları test edin.` };
    return { ok: false, error: `eBay HTTP ${r.status}${ebayErrorMessage(r.json) ? `: ${ebayErrorMessage(r.json)}` : ""}` };
  } catch (e) { return { ok: false, error: `eBay'e ulaşılamadı: ${(e as Error).message}` }; }
}

/** Kayıtlı eBay ürününü API'den toplar ve yazar. İlan bittiyse / bulunamazsa unavailable. */
export async function scrapeEbayProduct(tenantId: string, product: Pick<AffiliateProductRow, "id" | "externalId" | "marketplace">, variationId: string | null = null): Promise<ImportResult> {
  const cfg = await getAffiliateApiConfig(tenantId);
  const marketId = ebayMarketForDomain(product.marketplace) ?? cfg.ebay.marketplace ?? "EBAY_US";
  const got = await fetchEbayItem(cfg.ebay, { itemId: product.externalId, variationId }, marketId);
  if (!got.ok || !got.item) {
    await saveAffiliateScrape(tenantId, product.id, { data: null, reviews: [], status: "error", error: got.error ?? "eBay ilanı alınamadı." });
    if (got.notFound) await markAffiliateUnavailable(tenantId, product.id);
    return { ok: false, id: product.id, status: "error", error: got.error, via: "api" };
  }
  const { data } = mapEbayItem(got.item, { marketId, legacyId: product.externalId, description: got.description });
  const [categoryId, brandId] = await Promise.all([
    ensureAffiliateCategoryPath(tenantId, data.categoryPath, "ebay"),
    data.rawBrand ? ensureAffiliateBrand(tenantId, data.rawBrand) : Promise.resolve(null),
  ]);
  const status: AffiliateScrapeStatus = data.images.length && data.title ? "ok" : "partial";
  const saved = await saveAffiliateScrape(tenantId, product.id, { data, reviews: [], status, error: null, categoryId, brandId });
  return { ok: true, id: product.id, status, title: data.title, via: "api", ...saved };
}

/** eBay ilan linkiyle ürün ekler (varsa günceller). Pazar: linkin alan adı → yoksa ayardaki pazar. */
export async function importEbayRef(tenantId: string, ref: EbayRef): Promise<ImportResult> {
  const cfg = await getAffiliateApiConfig(tenantId);
  if (!cfg.ebay.clientId || !cfg.ebay.clientSecret) return { ok: false, error: "eBay API anahtarları kayıtlı değil (Affiliate > Platformlar > eBay)." };
  const marketId = ref.marketId && EBAY_MARKETS[ref.marketId] ? ref.marketId : (EBAY_MARKETS[cfg.ebay.marketplace] ? cfg.ebay.marketplace : "EBAY_US");
  const domain = EBAY_MARKETS[marketId].domain;
  const platform = await findOrCreateAffiliatePlatform(tenantId, "ebay", domain, ebayMarketName(marketId));
  const { id, created } = await createAffiliateProduct(tenantId, {
    marketplace: domain, externalId: ref.itemId, sourceUrl: ebayItemUrl(ref.itemId, marketId), platformId: platform?.id ?? null,
  });
  return { ...(await scrapeEbayProduct(tenantId, { id, externalId: ref.itemId, marketplace: domain }, ref.variationId)), created };
}
