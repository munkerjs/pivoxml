// Sunucu: yönetimin görsel fiyat haritası (platform ayarı), süreç içi 60 sn önbellek. Worker-safe (göreli import).
import { getPlatformSettings } from "@velocity/db";
import { sanitizePriceMap, shownPrice, type ImagePriceMap } from "./imagePricing";

let cache: { at: number; map: ImagePriceMap } | null = null;

export async function getImagePriceMap(): Promise<ImagePriceMap> {
  if (cache && Date.now() - cache.at < 60_000) return cache.map;
  const map = sanitizePriceMap((await getPlatformSettings().catch(() => null))?.imagePricing ?? {});
  cache = { at: Date.now(), map };
  return map;
}
export function clearImagePriceCache() { cache = null; }

/** Faturalanan (müşteriye gösterilen) tutar — kullanım loguna ve müşteri ekranına. */
export async function billedPrice(id: string, costUsd: number): Promise<number> {
  return shownPrice(id, costUsd, await getImagePriceMap());
}
