/** Gözlem içindir: fiyat/stok hesaplarını veya gönderim gövdesini değiştirmez.
 * Önceki değerler son başarılı gönderim kaydıdır; siteden canlı okunmuş değer değildir. */
export function describeSyncValues(
  previous: { lastSyncedPrice: string | null; lastSyncedStock: number | null },
  price: number | null, stock: number | null, body: Record<string, unknown> = {},
) {
  const parsedPrice = previous.lastSyncedPrice == null ? null : Number(previous.lastSyncedPrice);
  const fields = new Set<string>();
  if (price != null) fields.add("price");
  if (stock != null) fields.add("stock");
  const mapped: Record<string, string> = { sale_price: "salePrice", name: "name", short_description: "shortDescription", description: "longDescription", weight: "weight", images: "images", AdditionalShippingCharge: "additionalShipping" };
  for (const [key, label] of Object.entries(mapped)) if (Object.hasOwn(body, key)) fields.add(label);
  if (Array.isArray(body.meta_data)) {
    for (const meta of body.meta_data) {
      const key = typeof meta?.key === "string" ? meta.key : "";
      if (key === "_vst_ask_price_when_out_of_stock") fields.add("askPriceWhenOutOfStock");
      else if (key === "_vst_min_qty") fields.add("orderIncrement");
      else if (key === "_vst_free_shipping") fields.add("freeShipping");
      else if (key) fields.add("seoMeta");
    }
  }
  return { previousPrice: parsedPrice != null && Number.isFinite(parsedPrice) ? parsedPrice : null, previousStock: previous.lastSyncedStock, sentFields: [...fields] };
}
