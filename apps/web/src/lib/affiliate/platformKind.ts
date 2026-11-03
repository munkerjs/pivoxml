// Platform türü + görünen adlar — SAF ve BAĞIMSIZ (hiç import yok): istemci bileşenleri de kullanır. links.ts (sunucu; cheerio /
// node:crypto zincirine bağlı) buradan yeniden dışa aktarır — istemci kodu links.ts'yi DEĞİL bu dosyayı içe aktarmalı.

export type AffiliateKind = "amazon" | "etsy" | "ebay";

/** Pazaryeri alan adı → platform (affiliate_products.marketplace: amazon.de / etsy.com / ebay.co.uk …). */
export function affiliateKindOf(marketplace: string): AffiliateKind {
  const h = marketplace.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  return h.startsWith("etsy.") ? "etsy" : h.startsWith("ebay.") ? "ebay" : "amazon";
}

export const PLATFORM_LABEL: Record<AffiliateKind, string> = { amazon: "Amazon", etsy: "Etsy", ebay: "eBay" };
/** Ürün kimliğinin adı (panel): ASIN / ilan no. */
export const EXTERNAL_ID_LABEL: Record<AffiliateKind, string> = { amazon: "ASIN", etsy: "Etsy ilan no", ebay: "eBay ilan no" };
