// Panelde ürün görseli adresi: büyük tedarikçi görsellerini /api/img ile küçültülmüş (WebP, önbellekli) yükler.
// İstemci de import eder (saf, bağımlılıksız).
export const IMG_WIDTHS = [128, 320, 800, 1600] as const;
export type ImgWidth = (typeof IMG_WIDTHS)[number];

export function imgUrl(src: string | null | undefined, w: ImgWidth): string | null {
  if (!src) return null;
  if (!/^https?:\/\//i.test(src) && !src.startsWith("/uploads/")) return src; // data:, blob: vb. olduğu gibi
  return `/api/img?w=${w}&u=${encodeURIComponent(src)}`;
}
