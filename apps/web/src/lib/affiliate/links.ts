// Platformdan bağımsız ortaklık bağlantısı + SKU + "nereden alınır" teklif listesi — SAF (ağ/db yok; birim testli).
// Amazon: /dp/ASIN?tag=…; Etsy: Awin cread.php (ued = ilan adresi); eBay: Browse API itemAffiliateWebUrl ya da EPN parametreleri.
// Kimlik eksikse bağlantı ortaklıksız ürün adresi olur ve `warning` döner (panel gösterir; Amazon'da yayın zaten reddedilir).
import { buildAmazonAffiliateUrl, amazonCountryCode } from "./amazon";
import { buildAwinUrl, etsyListingUrl } from "./etsy";
import { ebayAffiliateUrl, ebayItemUrl, ebayMarketForDomain } from "./ebay";
import { affiliateSku } from "./publishPayload";

export type AffiliateKind = "amazon" | "etsy" | "ebay";

/** Pazaryeri alan adı → platform (affiliate_products.marketplace: amazon.de / etsy.com / ebay.co.uk …). */
export function affiliateKindOf(marketplace: string): AffiliateKind {
  const h = marketplace.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  return h.startsWith("etsy.") ? "etsy" : h.startsWith("ebay.") ? "ebay" : "amazon";
}

export const PLATFORM_LABEL: Record<AffiliateKind, string> = { amazon: "Amazon", etsy: "Etsy", ebay: "eBay" };
/** Ürün kimliğinin adı (panel): ASIN / ilan no. */
export const EXTERNAL_ID_LABEL: Record<AffiliateKind, string> = { amazon: "ASIN", etsy: "Etsy ilan no", ebay: "eBay ilan no" };

export interface LinkSettings {
  /** Bu ürün × site için çözülmüş Amazon takip kimliği (site × pazaryeri → platform → genel). */
  amazonTag: string | null | undefined;
  awinPublisherId: string; awinEtsyMid: string; ebayCampaignId: string;
}
export interface LinkResult { url: string; tagged: boolean; warning: string | null }
export interface LinkProduct { marketplace: string; externalId: string; affiliateUrl?: string | null }

/** Ürünün sitede kullanılacak ortaklık bağlantısı. */
export function affiliateLinkFor(p: LinkProduct, s: LinkSettings): LinkResult {
  const kind = affiliateKindOf(p.marketplace);
  if (kind === "etsy") {
    const r = buildAwinUrl(etsyListingUrl(p.externalId), { publisherId: s.awinPublisherId, advertiserId: s.awinEtsyMid });
    return { ...r, warning: r.tagged ? null : "Awin yayıncı kimliği ya da Etsy reklamveren kimliği girilmemiş; Etsy bağlantısı ortaklıksız (satış size yazılmaz)." };
  }
  if (kind === "ebay") {
    const marketId = ebayMarketForDomain(p.marketplace) ?? "EBAY_US";
    const r = ebayAffiliateUrl({ stored: p.affiliateUrl, itemUrl: ebayItemUrl(p.externalId, marketId), marketId, campaignId: s.ebayCampaignId });
    return { ...r, warning: r.tagged ? null : "eBay Partner Network kampanya numarası girilmemiş; eBay bağlantısı ortaklıksız (satış size yazılmaz)." };
  }
  const tag = (s.amazonTag ?? "").trim();
  return {
    url: buildAmazonAffiliateUrl({ domain: p.marketplace, asin: p.externalId }, tag),
    tagged: !!tag,
    warning: tag ? null : "Amazon Ortaklık kimliği kayıtlı değil; Amazon bağlantısı ortaklıksız (satış size yazılmaz).",
  };
}

/** Woo SKU: Amazon PA-<ASIN>-<ÜLKE> (değişmedi), Etsy PA-ETSY-<ilan>, eBay PA-EBAY-<ilan>. */
export function affiliateSkuFor(p: { marketplace: string; externalId: string }): string {
  const kind = affiliateKindOf(p.marketplace);
  if (kind === "etsy") return `PA-ETSY-${p.externalId}`;
  if (kind === "ebay") return `PA-EBAY-${p.externalId}`;
  return affiliateSku(p.externalId, amazonCountryCode(p.marketplace));
}

/** Temanın `_pa_offers` metası: [{platform, label, marketplace, url, click?, unavailable?}] — ana teklif İLK sırada. */
export interface OfferMeta { platform: AffiliateKind; label: string; marketplace: string; url: string; click?: string; unavailable?: boolean }

export const MAX_OFFERS = 8;

/** Ana teklif + diğerleri: ana ilk, aynı bağlantı tekrar etmez, yalnız https, en çok MAX_OFFERS. */
export function buildOffersMeta(primary: OfferMeta, others: OfferMeta[]): OfferMeta[] {
  const out: OfferMeta[] = [];
  const seen = new Set<string>();
  for (const o of [primary, ...others]) {
    if (!/^https:\/\//i.test(o.url) || seen.has(o.url)) continue;
    seen.add(o.url);
    out.push({
      platform: o.platform, label: o.label, marketplace: o.marketplace, url: o.url,
      ...(o.click && /^https:\/\//i.test(o.click) ? { click: o.click } : {}),
      ...(o.unavailable ? { unavailable: true } : {}),
    });
    if (out.length >= MAX_OFFERS) break;
  }
  return out;
}

export function offerMetaFor(p: LinkProduct & { unavailableSince?: Date | null }, link: LinkResult, click: string | null): OfferMeta {
  const kind = affiliateKindOf(p.marketplace);
  return { platform: kind, label: PLATFORM_LABEL[kind], marketplace: p.marketplace.toLowerCase().replace(/^www\./, ""), url: link.url, ...(click ? { click } : {}), ...(p.unavailableSince ? { unavailable: true } : {}) };
}
