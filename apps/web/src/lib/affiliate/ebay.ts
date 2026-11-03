// eBay — SAF (ağ yok; birim testli): ilan linki ayrıştırma, Browse API yanıtı → affiliate ürün verisi, EPN ortaklık bağlantısı.
// KURAL: eBay sayfaları HTML kazınarak ÇEKİLMEZ; veri yalnız resmi Browse API'den (ebayApi.ts). Açıklama sitede GÖSTERİLMEZ
// (Amazon'daki gibi içerik AI ile yazılır; ham açıklama yalnız AI girdisi). Fiyat kaydedilir, sitede gösterilmez (güvenli mod).
// Worker'dan da çağrılabilir: yalnız göreli/paket import.
import type { AffiliateScrapeData, AffiliateSpec } from "@velocity/db";

export const EBAY_API = "https://api.ebay.com";
export const EBAY_OAUTH_SCOPE = "https://api.ebay.com/oauth/api_scope";

/**
 * eBay pazarları: X-EBAY-C-MARKETPLACE-ID → site alan adı, para birimi, dil ve EPN "rotation id" (mkrid).
 * mkrid kaynağı: eBay Partner Network yardım merkezi "Rotation IDs" tablosu (partnerhelp.ebay.com — EPN bağlantı yapısı / Link
 * Generator, 2026-11 itibarıyla). Değişirse YALNIZ bu tablo güncellenir; Browse API itemAffiliateWebUrl döndürdüğünde bu tabloya
 * hiç gerek kalmaz (yedek yol).
 */
export const EBAY_MARKETS: Record<string, { name: string; host: string; domain: string; currency: string; lang: string; rotation: string }> = {
  EBAY_US: { name: "ABD", host: "www.ebay.com", domain: "ebay.com", currency: "USD", lang: "en", rotation: "711-53200-19255-0" },
  EBAY_GB: { name: "Birleşik Krallık", host: "www.ebay.co.uk", domain: "ebay.co.uk", currency: "GBP", lang: "en", rotation: "710-53481-19255-0" },
  EBAY_DE: { name: "Almanya", host: "www.ebay.de", domain: "ebay.de", currency: "EUR", lang: "de", rotation: "707-53477-19255-0" },
  EBAY_AU: { name: "Avustralya", host: "www.ebay.com.au", domain: "ebay.com.au", currency: "AUD", lang: "en", rotation: "705-53470-19255-0" },
  EBAY_CA: { name: "Kanada", host: "www.ebay.ca", domain: "ebay.ca", currency: "CAD", lang: "en", rotation: "706-53473-19255-0" },
  EBAY_FR: { name: "Fransa", host: "www.ebay.fr", domain: "ebay.fr", currency: "EUR", lang: "fr", rotation: "709-53476-19255-0" },
  EBAY_IT: { name: "İtalya", host: "www.ebay.it", domain: "ebay.it", currency: "EUR", lang: "it", rotation: "724-53478-19255-0" },
  EBAY_ES: { name: "İspanya", host: "www.ebay.es", domain: "ebay.es", currency: "EUR", lang: "es", rotation: "1185-53479-19255-0" },
  EBAY_AT: { name: "Avusturya", host: "www.ebay.at", domain: "ebay.at", currency: "EUR", lang: "de", rotation: "5221-53469-19255-0" },
  EBAY_BE: { name: "Belçika", host: "www.befr.ebay.be", domain: "ebay.be", currency: "EUR", lang: "fr", rotation: "1553-53471-19255-0" },
  EBAY_CH: { name: "İsviçre", host: "www.ebay.ch", domain: "ebay.ch", currency: "CHF", lang: "de", rotation: "5222-53480-19255-0" },
  EBAY_IE: { name: "İrlanda", host: "www.ebay.ie", domain: "ebay.ie", currency: "EUR", lang: "en", rotation: "5282-53468-19255-0" },
  EBAY_NL: { name: "Hollanda", host: "www.ebay.nl", domain: "ebay.nl", currency: "EUR", lang: "nl", rotation: "1346-53482-19255-0" },
  EBAY_PL: { name: "Polonya", host: "www.ebay.pl", domain: "ebay.pl", currency: "PLN", lang: "pl", rotation: "4908-226936-19255-0" },
};

/** Alan adı (www/m/befr/benl önekli olabilir) → pazar kimliği; eBay değilse null, tanınmayan eBay alan adında "". */
export function ebayMarketForHost(host: string): string | null {
  const h = host.toLowerCase().replace(/^(?:(?:www|m|cgi|befr|benl)\.)+/, "");
  if (!/^ebay\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(h)) return null;
  for (const [id, m] of Object.entries(EBAY_MARKETS)) if (m.domain === h) return id;
  return "";
}

/** Pazaryeri alan adı (affiliate_products.marketplace, ör. ebay.de) → pazar kimliği; bilinmiyorsa null. */
export function ebayMarketForDomain(domain: string): string | null {
  const id = ebayMarketForHost(domain);
  return id || null;
}

export function ebayMarketName(marketId: string): string {
  return `eBay ${EBAY_MARKETS[marketId]?.name ?? marketId.replace(/^EBAY_/, "")}`;
}

export interface EbayRef { itemId: string; variationId: string | null; marketId: string | null }

/**
 * İlan linki → eski ilan no (+ varyasyon no `var`, + alan adından pazar). Desteklenen: /itm/<no>, /itm/<başlık>/<no>,
 * ViewItem&item=<no>, rover.ebay.com …&mpre=<kodlu ilan adresi>. Kısa link (ebay.us) çözülmeden null. Katalog (/p/) sayfası desteklenmez.
 */
export function parseEbayUrl(raw: string): EbayRef | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  if (/^rover\.ebay\./.test(host) && u.searchParams.get("mpre")) return parseEbayUrl(u.searchParams.get("mpre")!);
  const market = ebayMarketForHost(host);
  if (market === null) return null;
  const m = u.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,15})(?:[/?#]|$)/) ?? (/^\d{9,15}$/.test(u.searchParams.get("item") ?? "") ? [, u.searchParams.get("item")!] : null);
  if (!m?.[1]) return null;
  const v = u.searchParams.get("var");
  return { itemId: m[1], variationId: v && /^\d{6,20}$/.test(v) ? v : null, marketId: market || null };
}

export function isEbayShortLink(raw: string): boolean {
  try { return /^(www\.)?ebay\.(us|to)$/i.test(new URL(raw.trim()).hostname); } catch { return false; }
}

export function ebayItemUrl(itemId: string, marketId: string): string {
  return `https://${EBAY_MARKETS[marketId]?.host ?? "www.ebay.com"}/itm/${itemId}`;
}

/** EPN parametreleri (mkcid=1 = EPN kanalı, toolid=10001 = genel bağlantı, mkevt=1 = tıklama olayı). */
export function buildEpnUrl(itemUrl: string, marketId: string, campaignId: string): string | null {
  const rot = EBAY_MARKETS[marketId]?.rotation;
  const camp = campaignId.trim();
  if (!rot || !/^\d{6,15}$/.test(camp)) return null;
  let u: URL;
  try { u = new URL(itemUrl); } catch { return null; }
  for (const k of ["mkcid", "mkrid", "campid", "toolid", "mkevt", "customid", "siteid"]) u.searchParams.delete(k);
  u.searchParams.set("mkcid", "1");
  u.searchParams.set("mkrid", rot);
  u.searchParams.set("campid", camp);
  u.searchParams.set("toolid", "10001");
  u.searchParams.set("mkevt", "1");
  return u.toString();
}

/**
 * Sitedeki bağlantı: API'nin verdiği itemAffiliateWebUrl (ŞU ANKİ kampanya numarasını taşıyorsa) → yoksa ilan adresine EPN
 * parametreleri → kampanya yoksa ortaklıksız ilan adresi (panel uyarır).
 */
export function ebayAffiliateUrl(i: { stored: string | null | undefined; itemUrl: string; marketId: string | null; campaignId: string | null | undefined }): { url: string; tagged: boolean } {
  const camp = (i.campaignId ?? "").trim();
  if (!camp) return { url: i.itemUrl, tagged: false };
  if (i.stored && /^https:\/\//i.test(i.stored) && new RegExp(`[?&]campid=${camp}(&|$)`).test(i.stored)) return { url: i.stored, tagged: true };
  const built = i.marketId ? buildEpnUrl(i.itemUrl, i.marketId, camp) : null;
  return built ? { url: built, tagged: true } : { url: i.itemUrl, tagged: false };
}

// ── Browse API yanıt türleri (yalnız kullandığımız alanlar) ──
export interface EbayItemResponse {
  itemId?: string; legacyItemId?: string; title?: string; shortDescription?: string; description?: string;
  price?: { value?: string; currency?: string }; marketingPrice?: { originalPrice?: { value?: string; currency?: string } };
  categoryPath?: string; condition?: string; brand?: string; mpn?: string; gtin?: string;
  image?: { imageUrl?: string }; additionalImages?: { imageUrl?: string }[];
  itemWebUrl?: string; itemAffiliateWebUrl?: string;
  localizedAspects?: { type?: string; name?: string; value?: string }[];
  estimatedAvailabilities?: { estimatedAvailabilityStatus?: string }[];
  itemEndDate?: string; seller?: { username?: string };
  primaryProductReviewRating?: { averageRating?: string; reviewCount?: number };
}
export interface EbayItemGroupResponse { items?: EbayItemResponse[]; commonDescriptions?: { description?: string; itemIds?: string[] }[] }
export interface EbayErrorResponse { errors?: { errorId?: number; message?: string; longMessage?: string }[] }

export function ebayErrorId(json: unknown): number | null {
  const e = (json as EbayErrorResponse | null)?.errors?.[0];
  return typeof e?.errorId === "number" ? e.errorId : null;
}
export function ebayErrorMessage(json: unknown): string {
  const e = (json as EbayErrorResponse | null)?.errors?.[0];
  return String(e?.longMessage || e?.message || "").slice(0, 300);
}

/** Çok varyasyonlu ilan: get_item_by_legacy_id 11006 döner → get_items_by_item_group ile okunur. */
export const EBAY_ERR_ITEM_GROUP = 11006;

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** eBay açıklama HTML'i → düz metin (yalnız AI girdisi; sitede gösterilmez). Betik/stil blokları atılır. */
export function ebayDescriptionText(html: string | null | undefined): string {
  return String(html ?? "")
    .replace(/<(script|style|noscript|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_m, n: string) => { const c = Number(n); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : " "; })
    .replace(/&([a-z]+);/gi, (m, n: string) => ENT[n.toLowerCase()] ?? m)
    .replace(/[ \t\f\v]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const https = (u: string | null | undefined) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);
const money = (v: string | undefined) => { const n = parseFloat(String(v ?? "")); return Number.isFinite(n) ? n : null; };

/** localizedAspects → özellikler (+ durum). Aynı ad tekrar ederse ilki. */
export function ebaySpecs(it: EbayItemResponse): AffiliateSpec[] {
  const out: AffiliateSpec[] = [];
  const seen = new Set<string>();
  const add = (name: string | undefined, value: string | undefined) => {
    const n = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const v = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
    if (!n || !v || seen.has(n.toLowerCase())) return;
    seen.add(n.toLowerCase());
    out.push({ name: n, value: v });
  };
  for (const a of it.localizedAspects ?? []) add(a.name, a.value);
  if (it.condition) add("Condition", it.condition);
  if (it.mpn) add("MPN", it.mpn);
  return out.slice(0, 60);
}

export interface EbayMapped { data: AffiliateScrapeData; itemUrl: string }

/**
 * Browse API ilanı → affiliate ürün verisi. `itemAffiliateWebUrl` (istekte X-EBAY-C-ENDUSERCTX affiliateCampaignId verildiyse)
 * affiliateUrl olarak saklanır. Stok yok / ilan bitti → unavailable.
 */
export function mapEbayItem(it: EbayItemResponse, opts: { marketId: string; legacyId: string; description?: string | null; now?: Date }): EbayMapped {
  const imgs = [https(it.image?.imageUrl), ...(it.additionalImages ?? []).map((x) => https(x.imageUrl))].filter((x): x is string => !!x);
  const avail = it.estimatedAvailabilities?.[0]?.estimatedAvailabilityStatus ?? null;
  const ended = !!it.itemEndDate && Date.parse(it.itemEndDate) < (opts.now ?? new Date()).getTime();
  const rating = it.primaryProductReviewRating;
  const desc = [it.shortDescription?.trim() ?? "", ebayDescriptionText(opts.description ?? it.description)].filter(Boolean);
  const itemUrl = ebayItemUrl(opts.legacyId, opts.marketId);
  const data: AffiliateScrapeData = {
    title: String(it.title ?? "").replace(/\s+/g, " ").trim().slice(0, 500),
    price: money(it.price?.value), listPrice: money(it.marketingPrice?.originalPrice?.value), currency: it.price?.currency ?? null,
    rating: money(rating?.averageRating), reviewCount: typeof rating?.reviewCount === "number" ? rating.reviewCount : null,
    availability: avail ?? (ended ? "ENDED" : null),
    rawBrand: it.brand?.trim() || null,
    categoryPath: String(it.categoryPath ?? "").split("|").map((s) => s.trim()).filter(Boolean).slice(0, 8),
    images: [...new Set(imgs)].slice(0, 20),
    videos: [],
    features: [],
    specs: ebaySpecs(it),
    description: [...new Set(desc)].join("\n\n").slice(0, 8000),
    reviewInsights: null,
    unavailable: avail === "OUT_OF_STOCK" || ended,
    affiliateUrl: https(it.itemAffiliateWebUrl),
    lang: EBAY_MARKETS[opts.marketId]?.lang ?? null,
  };
  return { data, itemUrl };
}

/** Grup yanıtından (çok varyasyonlu ilan) ilk ilan + ortak açıklama. */
export function pickEbayGroupItem(g: EbayItemGroupResponse): { item: EbayItemResponse | null; description: string | null } {
  const item = g.items?.[0] ?? null;
  const description = g.commonDescriptions?.[0]?.description ?? item?.description ?? null;
  return { item, description };
}
