// Affiliate ürün → WooCommerce harici (external) ürün gövdesi. SAF (ağ/db yok; birim testli).
// Güvenli mod: fiyat yok, Amazon açıklama metni gönderilmez (inceleme/karar/artı-eksi Faz 3'te AI içerikten gelir).
// Tema (PivoAffiliate) `_pa_*` metalarını okur; sözleşme docs/superpowers/specs/2026-11-03-pivoaffiliate-design.md.
import { createHash } from "node:crypto";
import type { AffiliateProductRow } from "@velocity/db";

export interface PayloadInput {
  product: Pick<AffiliateProductRow, "title" | "externalId" | "marketplace" | "images" | "videos" | "specs" | "scrapedAt" | "updatedAt">;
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
}

export const AFFILIATE_MAX_IMAGES = 10;

/** Görsel listesinin özeti — değişmedikçe yeniden gönderilmez. */
export function imagesHash(images: string[]): string {
  return createHash("sha1").update(images.slice(0, AFFILIATE_MAX_IMAGES).join("\n")).digest("hex").slice(0, 16);
}

export function affiliateSku(asin: string, country: string): string {
  return `PA-${asin}-${country.toUpperCase()}`;
}

export function buildAffiliateWooPayload(i: PayloadInput): Record<string, unknown> {
  const can = (field: string) => !i.isUpdate || !i.allowed || i.allowed.includes(field);
  const meta: { key: string; value: string }[] = [
    { key: "_pa_asin", value: i.product.externalId },
    { key: "_pa_marketplace", value: i.product.marketplace },
    { key: "_pa_specs", value: JSON.stringify(i.product.specs ?? []) },
    { key: "_pa_videos", value: JSON.stringify(i.product.videos ?? []) },
    { key: "_pa_updated", value: (i.product.scrapedAt ?? i.product.updatedAt ?? new Date()).toISOString() },
  ];
  if (can("brand")) meta.push({ key: "_vst_brand", value: i.brandName ?? "" });
  if (i.pivoseoSkip !== null) meta.push({ key: "_pivoseo_skip", value: i.pivoseoSkip });

  const body: Record<string, unknown> = {
    type: "external",
    status: "publish",
    external_url: i.affiliateUrl,
    button_text: "",
    regular_price: "",
    sale_price: "",
    sku: affiliateSku(i.product.externalId, i.country),
    meta_data: meta,
  };
  if (can("name")) body.name = i.product.title;
  if (!i.isUpdate) { body.description = ""; body.short_description = ""; }
  if (i.wooCategoryId && can("category")) body.categories = [{ id: i.wooCategoryId }];
  if (i.sendImages && can("images") && i.product.images.length) {
    body.images = i.product.images.slice(0, AFFILIATE_MAX_IMAGES).map((src, n) => ({ src, alt: n === 0 ? i.product.title : "" }));
  }
  return body;
}
