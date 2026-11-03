// Etsy — SAF (ağ yok; birim testli): ilan linki ayrıştırma, Open API v3 yanıtı → affiliate ürün verisi, Awin ortaklık bağlantısı.
// KURAL: Etsy sayfaları HTML kazınarak ÇEKİLMEZ; veri yalnız resmi Open API v3'ten gelir (etsyApi.ts). Kısa link (etsy.me) yalnız
// yönlendirme izlenerek çözülür. Fiyat/para birimi kaydedilir ama sitede gösterilmez (güvenli mod).
// Worker'dan da çağrılabilir: yalnız göreli/paket import.
import type { AffiliateScrapeData, AffiliateReviewInput, AffiliateSpec, AffiliateVideo } from "@velocity/db";

export const ETSY_DOMAIN = "etsy.com";
export const ETSY_API = "https://api.etsy.com/v3/application";

export interface EtsyRef { listingId: string; locale: string | null }

/** etsy.com / www.etsy.com / m.etsy.com (ülke alt alan adı da olabilir) mı? */
export function isEtsyHost(host: string): boolean {
  return /^(?:[a-z0-9-]+\.)?etsy\.com$/i.test(host);
}

/** İlan linki → ilan no (+ yol başındaki yerel ayar, ör. /de/ ya da /de-en/). Kısa link (etsy.me) çözülmeden null. */
export function parseEtsyUrl(raw: string): EtsyRef | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !isEtsyHost(u.hostname)) return null;
  const m = u.pathname.match(/^(?:\/([a-z]{2}(?:-[a-z]{2,3})?))?\/listing\/(\d{4,15})(?:[/?#]|$)/i);
  if (!m) return null;
  return { listingId: m[2], locale: m[1] ? m[1].toLowerCase() : null };
}

export function isEtsyShortLink(raw: string): boolean {
  try { return /^(www\.)?etsy\.me$/i.test(new URL(raw.trim()).hostname); } catch { return false; }
}

export function etsyListingUrl(listingId: string): string {
  return `https://www.etsy.com/listing/${listingId}`;
}

/**
 * Etsy ortaklığı Awin üzerinden: `cread.php?awinmid=<Etsy reklamveren kimliği>&awinaffid=<yayıncı kimliği>&ued=<ürün adresi>`.
 * Reklamveren kimliği pazara göre değişir (kullanıcı Awin panelinden girer). İkisinden biri boşsa ortaklıksız ürün adresi döner
 * (panel uyarır; satış kullanıcıya yazılmaz).
 */
export function buildAwinUrl(productUrl: string, cfg: { publisherId?: string | null; advertiserId?: string | null }): { url: string; tagged: boolean } {
  const affid = (cfg.publisherId ?? "").trim();
  const mid = (cfg.advertiserId ?? "").trim();
  if (!/^\d{1,12}$/.test(affid) || !/^\d{1,12}$/.test(mid)) return { url: productUrl, tagged: false };
  return { url: `https://www.awin1.com/cread.php?awinmid=${mid}&awinaffid=${affid}&ued=${encodeURIComponent(productUrl)}`, tagged: true };
}

/**
 * x-api-key başlık adayları: Etsy'nin güncel biçimi "<keystring>:<shared secret>"; eski uygulamalar yalnız keystring kabul eder.
 * Sırayla denenir (ilki 401/403 dönerse ikincisi).
 */
export function etsyApiKeyCandidates(keystring: string, secret?: string | null): string[] {
  const k = keystring.trim();
  const s = (secret ?? "").trim();
  if (!k) return [];
  return s ? [`${k}:${s}`, k] : [k];
}

// ── API yanıt türleri (yalnız kullandığımız alanlar; Open API v3 ShopListingWithAssociations) ──
export interface EtsyListingResponse {
  listing_id: number; title?: string; description?: string; state?: string; url?: string; language?: string | null;
  price?: { amount: number; divisor: number; currency_code: string } | null;
  quantity?: number; tags?: string[]; materials?: string[]; style?: string[];
  who_made?: string | null; when_made?: string | null; listing_type?: string | null; is_personalizable?: boolean; is_customizable?: boolean;
  item_weight?: number | null; item_weight_unit?: string | null;
  item_length?: number | null; item_width?: number | null; item_height?: number | null; item_dimensions_unit?: string | null;
  taxonomy_id?: number | null; num_favorers?: number;
  shop?: { shop_id?: number; shop_name?: string; title?: string | null } | null;
  images?: { url_fullxfull?: string; url_570xN?: string; rank?: number; alt_text?: string | null }[] | null;
  videos?: { video_url?: string; thumbnail_url?: string; video_state?: string }[] | null;
}
export interface EtsyTaxonomyNode { id: number; name: string; children?: EtsyTaxonomyNode[] }
export interface EtsyReviewResponse {
  listing_id?: number; rating?: number; review?: string | null; language?: string | null; image_url_fullxfull?: string | null;
  create_timestamp?: number; created_timestamp?: number; buyer_user_id?: number | null; transaction_id?: number | null;
}

/** Etsy API metinlerinde HTML varlıkları kodlu gelir ("&#39;", "&quot;", "&amp;"). */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_m, n: string) => { const c = Number(n); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; })
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => { const c = parseInt(n, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; })
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

const clean = (s: string | null | undefined) => decodeEntities(String(s ?? "")).replace(/\s+/g, " ").trim();
const https = (u: string | null | undefined) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);

/** Satıcı taksonomisi ağacında düğüme giden ad yolu (kökten yaprağa); bulunamazsa []. */
export function etsyTaxonomyPath(nodes: EtsyTaxonomyNode[], id: number | null | undefined): string[] {
  if (!id) return [];
  const walk = (list: EtsyTaxonomyNode[], trail: string[]): string[] | null => {
    for (const n of list) {
      const next = [...trail, n.name];
      if (n.id === id) return next;
      if (n.children?.length) { const r = walk(n.children, next); if (r) return r; }
    }
    return null;
  };
  return walk(nodes, []) ?? [];
}

const WHO_MADE: Record<string, string> = { i_did: "The seller", collective: "A member of the seller's shop", someone_else: "Another company or person" };

/** when_made: "made_to_order" → "Made to order", "2020_2025" → "2020–2025", "before_2006" → "Before 2006", "1990s" aynen. */
export function etsyWhenMade(v: string | null | undefined): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (s === "made_to_order") return "Made to order";
  const range = s.match(/^(\d{4})_(\d{4})$/);
  if (range) return `${range[1]}–${range[2]}`;
  const before = s.match(/^before_(\d{4})$/);
  if (before) return `Before ${before[1]}`;
  return s.replace(/_/g, " ");
}

/** Ölçü sayısı: gereksiz ondalık yok (12.0 → "12"). */
const num = (n: number) => String(Math.round(n * 100) / 100);

/** İlan → teknik özellikler (İngilizce etiketler; değerler yalnız API'deki gerçek veriden). */
export function etsySpecs(l: EtsyListingResponse): AffiliateSpec[] {
  const out: AffiliateSpec[] = [];
  const add = (name: string, value: string) => { const v = clean(value); if (v) out.push({ name, value: v.slice(0, 500) }); };
  if (l.who_made && WHO_MADE[l.who_made]) add("Made by", WHO_MADE[l.who_made]);
  add("Production", etsyWhenMade(l.when_made));
  if (l.materials?.length) add("Materials", l.materials.map(clean).filter(Boolean).join(", "));
  if (l.style?.length) add("Style", l.style.map(clean).filter(Boolean).join(", "));
  const dims = [l.item_length, l.item_width, l.item_height].filter((x): x is number => typeof x === "number" && x > 0);
  if (dims.length) add("Dimensions", `${dims.map(num).join(" × ")}${l.item_dimensions_unit ? ` ${l.item_dimensions_unit}` : ""}`);
  if (typeof l.item_weight === "number" && l.item_weight > 0) add("Weight", `${num(l.item_weight)}${l.item_weight_unit ? ` ${l.item_weight_unit}` : ""}`);
  if (l.is_personalizable) add("Personalization", "Available");
  if (l.listing_type === "download") add("Format", "Digital download");
  if (l.shop?.shop_name) add("Shop", l.shop.shop_name);
  return out;
}

/** Yerel ayar / dil kodu → içerik dili (en, de, fr …); bilinmiyorsa null. */
export function etsyLang(listingLang: string | null | undefined, urlLocale: string | null | undefined): string | null {
  const pick = (s: string | null | undefined) => {
    const m = String(s ?? "").toLowerCase().match(/^([a-z]{2})(?:[-_]|$)/);
    return m ? m[1] : null;
  };
  return pick(listingLang) ?? pick(urlLocale);
}

export interface EtsyMapped { data: AffiliateScrapeData; listingUrl: string }

/**
 * Open API v3 ilan yanıtı → affiliate ürün verisi. Açıklama sitede GÖSTERİLMEZ (yalnız AI girdisi). Marka = mağaza adı (el yapımı
 * üründe üretici satıcıdır). İlan "active" değilse (satıldı/süresi doldu/kaldırıldı) unavailable.
 */
export function mapEtsyListing(l: EtsyListingResponse, opts: { taxonomyPath?: string[]; urlLocale?: string | null } = {}): EtsyMapped {
  const images = [...(l.images ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map((i) => https(i.url_fullxfull) ?? https(i.url_570xN)).filter((x): x is string => !!x);
  const videos: AffiliateVideo[] = (l.videos ?? [])
    .filter((v) => !v.video_state || v.video_state === "active")
    .map((v) => ({ url: https(v.video_url) ?? "", ...(https(v.thumbnail_url) ? { thumb: https(v.thumbnail_url)! } : {}) }))
    .filter((v) => !!v.url);
  const price = l.price && l.price.divisor > 0 ? Math.round((l.price.amount / l.price.divisor) * 100) / 100 : null;
  const state = String(l.state ?? "active");
  const data: AffiliateScrapeData = {
    title: clean(l.title).slice(0, 500),
    price, listPrice: null, currency: l.price?.currency_code ?? null,
    rating: null, reviewCount: null,
    availability: state === "active" ? (l.quantity != null && l.quantity <= 0 ? "out_of_stock" : "active") : state,
    rawBrand: l.shop?.shop_name ? clean(l.shop.shop_name) : null,
    categoryPath: opts.taxonomyPath ?? [],
    images: [...new Set(images)].slice(0, 20),
    videos,
    features: [],
    specs: etsySpecs(l),
    description: decodeEntities(String(l.description ?? "")).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 8000),
    reviewInsights: null,
    unavailable: state !== "active" || (l.quantity != null && l.quantity <= 0),
    affiliateUrl: null,
    lang: etsyLang(l.language, opts.urlLocale),
  };
  return { data, listingUrl: etsyListingUrl(String(l.listing_id)) };
}

/** İlan yorumları → yorum kayıtları (yalnız AI girdisi; sitede birebir yorum gösterilmez). */
export function mapEtsyReviews(list: EtsyReviewResponse[]): AffiliateReviewInput[] {
  const out: AffiliateReviewInput[] = [];
  for (const r of list) {
    const body = clean(r.review);
    if (!body && r.rating == null) continue;
    const ts = r.created_timestamp ?? r.create_timestamp;
    const id = r.transaction_id ? `etsy-t${r.transaction_id}` : `etsy-${r.buyer_user_id ?? "x"}-${ts ?? out.length}`;
    out.push({
      externalId: id, author: "", rating: typeof r.rating === "number" ? r.rating : null, title: "", body: body.slice(0, 5000),
      reviewDate: ts ? new Date(ts * 1000).toISOString().slice(0, 10) : "", verified: true, helpfulVotes: 0,
      images: https(r.image_url_fullxfull) ? [r.image_url_fullxfull!] : [],
    });
  }
  return out;
}
