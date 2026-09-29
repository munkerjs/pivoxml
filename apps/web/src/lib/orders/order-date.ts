/** Woo yerel tarihi saat dilimsizdir. Stok dönemi karşılaştırmasında sunucu TZ'siyle tahmin edilmez. */
export function wooOrderDateString(order: Record<string, unknown>): string {
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i;
  const utc = typeof order.date_created_gmt === "string" ? order.date_created_gmt.trim() : "";
  const local = typeof order.date_created === "string" ? order.date_created.trim() : "";
  const value = utc ? (zoned.test(utc) ? utc : `${utc}Z`) : zoned.test(local) ? local : "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}
