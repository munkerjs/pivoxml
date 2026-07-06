// Pazaryeri kayıt defteri — YENİ PAZARYERİ EKLEME REÇETESİ:
// 1) packages/db channel_type enum'a + MARKETPLACE_TYPES'a değeri ekle (migration),
// 2) lib/marketplace/<sağlayıcı>/adapter.ts yaz (MarketplaceAdapter'ı uygula),
// 3) aşağıdaki ADAPTERS map'ine ekle + PROVIDERS kartını available:true yap. Çekirdek değişmez.
import type { MarketplaceAdapter } from "./types";
import { trendyolAdapter } from "./trendyol/adapter";

export const MARKETPLACE_ADAPTERS: Record<string, MarketplaceAdapter> = {
  trendyol: trendyolAdapter,
};

export function isMarketplace(type: string): boolean {
  return type in MARKETPLACE_ADAPTERS;
}

export function getMarketplaceAdapter(type: string): MarketplaceAdapter {
  const a = MARKETPLACE_ADAPTERS[type];
  if (!a) throw new Error(`Pazaryeri adaptörü bulunamadı: ${type}`);
  return a;
}

/** /marketplaces sayfasındaki sağlayıcı kartları (available=false → "Yakında"). */
export const MARKETPLACE_PROVIDERS: { key: string; label: string; available: boolean; description: string }[] = [
  { key: "trendyol", label: "Trendyol", available: true, description: "Türkiye'nin en büyük pazaryeri. Ürün açma, fiyat/stok senkronu ve sipariş takibi." },
  { key: "hepsiburada", label: "Hepsiburada", available: false, description: "Yakında — adaptör altyapısı hazır." },
  { key: "amazon", label: "Amazon", available: false, description: "Yakında — adaptör altyapısı hazır." },
  { key: "n11", label: "N11", available: false, description: "Yakında — adaptör altyapısı hazır." },
];
