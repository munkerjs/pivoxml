// Affiliate ürün → WooCommerce harici (external) ürün gövdesi. SAF (ağ/db yok; birim testli).
// Güvenli mod: fiyat yok, Amazon açıklama metni gönderilmez (inceleme/karar/artı-eksi Faz 3'te AI içerikten gelir).
// Tema (PivoAffiliate ≥1.0.0, kendi başına affiliate inceleme teması) `_pa_*` metalarını okur; sözleşme
// wordpress/pivoaffiliate/CLAUDE.md + docs/superpowers/specs/2026-11-03-pivoaffiliate-design.md. `_pa_platform` (amazon|etsy|ebay…)
// temada düğme/not metnindeki platform adını seçer ("Amazon'dan satın al", "Etsy'den satın al"); yoksa tema alan adından çıkarır.
// Çok platform (tema ≥1.1.0): `_pa_offers` = [{platform, label, marketplace, url, click?, unavailable?}] — ana teklif ilk sırada;
// `external_url` + `_pa_click` ana teklifle aynı kalır (eski tema geriye uyumlu: yalnız ana düğmeyi gösterir).
import { createHash } from "node:crypto";
import type { AffiliateProductRow } from "@velocity/db";
import type { PageContent } from "./content";
import type { OfferMeta } from "./links";
import { wooSeoMeta, type SeoPlugin } from "../msc/seoMeta";

export interface PayloadInput {
  product: Pick<AffiliateProductRow, "title" | "externalId" | "marketplace" | "images" | "videos" | "specs" | "scrapedAt" | "updatedAt"> & { unavailableSince?: Date | null; dataUpdatedAt?: Date | null };
  affiliateUrl: string;
  /** Ülke kodu (SKU eki), ör. "US". */
  country: string;
  brandName: string | null;
  wooCategoryId: number | null;
  /** Mevcut ürün güncellemesinde PivoSEO'nun izin verdiği alanlar (null = hepsi). */
  allowed: string[] | null;
  /** Mevcut ürün mü (false = oluşturma; PivoSEO kısıtı yalnız güncellemede). */
  isUpdate: boolean;
  /** Görseller gönderilsin mi (oluşturmada ya da görseller değiştiğinde). */
  sendImages: boolean;
  /** PivoSEO işareti (_pivoseo_skip); null = yazılmaz. */
  pivoseoSkip: "1" | "" | null;
  /** Sitenin dilindeki AI sayfa içeriği (yoksa yalnız iskelet gider; açıklamaya dokunulmaz). */
  content?: PageContent | null;
  /** Sitenin SEO eklentisi (SEO başlık/açıklama metaları); "none"/yok = yazılmaz. */
  seoPlugin?: SeoPlugin | "none" | null;
  /** Tıklama sayacı adresi (imzalı; tema sendBeacon ile çağırır). */
  clickUrl?: string | null;
  /** Güncellemede de yayına al (bilerek yeniden yayın; çöpteki ürünü geri getirir). Varsayılan: güncellemede durum gönderilmez
   *  → site sahibinin taslağa/çöpe aldığı ürün gece tazelemesinde dirilmez. */
  forcePublish?: boolean;
  /** Woo SKU (yoksa Amazon biçimi PA-<ASIN>-<ÜLKE>). */
  sku?: string;
  /** "Nereden alınır" teklifleri (ana ilk). Verilirse `_pa_offers` HER gönderimde yazılır (teklif çıkarıldıysa da güncellensin). */
  offers?: OfferMeta[];
}

export const AFFILIATE_MAX_IMAGES = 10;

/** Görsel listesinin özeti — değişmedikçe yeniden gönderilmez. */
export function imagesHash(images: string[]): string {
  return createHash("sha1").update(images.slice(0, AFFILIATE_MAX_IMAGES).join("\n")).digest("hex").slice(0, 16);
}

/** Pazaryeri alan adı → platform anahtarı (temanın pa_platforms() anahtarlarıyla aynı); tanınmazsa "". */
export function affiliatePlatformKey(marketplace: string): string {
  const host = marketplace.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  const label = host.split(".")[0];
  return ["amazon", "etsy", "ebay", "aliexpress", "walmart", "temu", "bestbuy", "target", "hepsiburada", "trendyol"].includes(label) ? label : "";
}

export function affiliateSku(asin: string, country: string): string {
  return `PA-${asin}-${country.toUpperCase()}`;
}

export function buildAffiliateWooPayload(i: PayloadInput): Record<string, unknown> {
  const can = (field: string) => !i.isUpdate || !i.allowed || i.allowed.includes(field);
  const meta: { key: string; value: string }[] = [
    { key: "_pa_asin", value: i.product.externalId },
    { key: "_pa_marketplace", value: i.product.marketplace },
    { key: "_pa_platform", value: affiliatePlatformKey(i.product.marketplace) },
    { key: "_pa_specs", value: JSON.stringify(i.product.specs ?? []) },
    { key: "_pa_videos", value: JSON.stringify(i.product.videos ?? []) },
    // Yalnız veri gerçekten tazelendiğinde (başarısız deneme "bugün güncellendi" göstermesin).
    { key: "_pa_updated", value: i.product.dataUpdatedAt ? i.product.dataUpdatedAt.toISOString() : "" },
    { key: "_pa_unavailable", value: i.product.unavailableSince ? "1" : "" },
  ];
  if (can("brand")) meta.push({ key: "_vst_brand", value: i.brandName ?? "" });
  const c = i.content;
  if (c && can("longDescription")) {
    meta.push(
      { key: "_pa_verdict", value: c.verdict },
      { key: "_pa_best_for", value: JSON.stringify(c.bestFor) },
      { key: "_pa_highlights", value: JSON.stringify(c.highlights) },
      { key: "_pa_pros", value: JSON.stringify(c.pros) },
      { key: "_pa_cons", value: JSON.stringify(c.cons) },
      { key: "_pa_faq", value: JSON.stringify(c.faq) },
    );
  }
  if (c && i.seoPlugin && i.seoPlugin !== "none") {
    meta.push(...wooSeoMeta(i.seoPlugin, { title: can("metaTitle") ? c.seoTitle : null, description: can("metaDescription") ? c.metaDescription : null }));
  }
  if (i.pivoseoSkip !== null) meta.push({ key: "_pivoseo_skip", value: i.pivoseoSkip });
  if (i.clickUrl) meta.push({ key: "_pa_click", value: i.clickUrl });
  if (i.offers) meta.push({ key: "_pa_offers", value: JSON.stringify(i.offers) });

  const body: Record<string, unknown> = {
    type: "external",
    ...(!i.isUpdate || i.forcePublish ? { status: "publish" } : {}),
    external_url: i.affiliateUrl,
    button_text: "",
    regular_price: "",
    sale_price: "",
    sku: i.sku || affiliateSku(i.product.externalId, i.country),
    meta_data: meta,
  };
  if (can("name")) body.name = c?.name || i.product.title;
  if (c) {
    if (can("longDescription")) body.description = c.reviewHtml;
    if (can("shortDescription")) body.short_description = c.verdict;
  } else if (!i.isUpdate) { body.description = ""; body.short_description = ""; }
  if (i.wooCategoryId && can("category")) body.categories = [{ id: i.wooCategoryId }];
  if (i.sendImages && can("images") && i.product.images.length) {
    body.images = i.product.images.slice(0, AFFILIATE_MAX_IMAGES).map((src, n) => ({ src, alt: n === 0 ? i.product.title : "" }));
  }
  return body;
}
