// Ürüne + siteye özel fiyat ayarı (ürün detayı > Fiyat Kuralı Etkisi > "Düzenle"). Ayrı tablo YOK: tek ürünün SKU'suna
// ve tek siteye daraltılmış normal bir fiyat kuralıdır → fiyat motoru, senkron, XML ve rakip fiyatı aynı yoldan çalışır.
// Saf ve istemci-güvenli. Kural en SON uygulanır (öncelik yüksek): marka/kategori kuralları sonrası fiyata göre ayarlar.
import type { PrRule } from "./pricingRules";

export const SITE_ADJUST_PREFIX = "Ürüne özel";
export const SITE_ADJUST_PRIORITY = 100000;

export type SiteAdjustMode = "percent" | "amount" | "target";

export const siteAdjustName = (sku: string, siteName: string) => `${SITE_ADJUST_PREFIX} · ${sku} · ${siteName}`;

/** Bu ürünün bu sitedeki ayar kuralı (SKU = eşit, yalnız bu site, adı önekli). */
export function findSiteAdjustRule(rules: PrRule[], sku: string, channelId: string): PrRule | null {
  const s = sku.trim().toLocaleLowerCase("tr-TR");
  if (!s) return null;
  return rules.find((r) => r.name.startsWith(SITE_ADJUST_PREFIX)
    && r.channelIds.length === 1 && r.channelIds[0] === channelId
    && r.conditions.length === 1 && r.conditions[0].field === "sku" && r.conditions[0].operator === "eq"
    && r.conditions[0].value.trim().toLocaleLowerCase("tr-TR") === s) ?? null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Kullanıcı girişini kural etkisine çevirir. Kural tutarları KDV HARİÇ işler; kullanıcı KDV dahil düşünür.
 *  - percent: kural sonrası fiyata göre ±% (değer olduğu gibi)
 *  - amount : KDV dahil ±₺ → KDV hariç fark
 *  - target : KDV dahil hedef fiyat → (hedef − ayarsız fiyat) KDV hariç fark (fark olarak saklanır)
 * beforeIncVat = bu sitede ayar UYGULANMADAN önceki KDV dahil fiyat. null = geçersiz giriş.
 */
export function siteAdjustEffect(mode: SiteAdjustMode, value: number, beforeIncVat: number, vatRate: number):
  { effectType: "percent" | "fixed"; effectValue: number } | null {
  if (!Number.isFinite(value)) return null;
  const k = 1 + (Number.isFinite(vatRate) ? vatRate : 0) / 100;
  if (mode === "percent") {
    if (value <= -100 || value > 1000) return null;
    return { effectType: "percent", effectValue: round2(value) };
  }
  if (mode === "amount") return { effectType: "fixed", effectValue: round2(value / k) };
  if (value <= 0) return null;
  return { effectType: "fixed", effectValue: round2((value - beforeIncVat) / k) };
}

/** Ayar sonrası KDV dahil fiyat (önizleme). */
export function siteAdjustPreview(effect: { effectType: "percent" | "fixed"; effectValue: number }, beforeIncVat: number, vatRate: number): number {
  const k = 1 + vatRate / 100;
  const ex = beforeIncVat / k;
  const after = effect.effectType === "percent" ? ex * (1 + effect.effectValue / 100) : ex + effect.effectValue;
  return Math.max(0, after) * k;
}
