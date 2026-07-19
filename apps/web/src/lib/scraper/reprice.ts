export type RepriceEffectType = "percent_below" | "fixed_below" | "percent_above" | "fixed_above" | "close_on_removal";

export interface RepriceInput {
  competitorEffective: number;
  netCostTRY: number;
  currentSalePrice: number;
  effectType: RepriceEffectType;
  effectValue: number;
  minMarginPct: number;
}

/** Rakip fiyatına göre yeni satış fiyatı; marj tabanı korunur. Gerek yoksa null.
 *  below → rakibin altına in (yalnız indirim). above → rakibin üstüne çık. close_on_removal → fiyat etkisi yok (null). */
export function computeReprice(i: RepriceInput): number | null {
  if (i.effectType === "close_on_removal") return null;
  if (!(i.competitorEffective > 0)) return null;
  const isAbove = i.effectType === "percent_above" || i.effectType === "fixed_above";
  const isPercent = i.effectType === "percent_below" || i.effectType === "percent_above";
  const delta = isPercent ? i.competitorEffective * ((i.effectValue || 0) / 100) : (i.effectValue || 0);
  const target = isAbove ? i.competitorEffective + delta : i.competitorEffective - delta;
  // "Altına in" yalnız indirim yapar (rakip zaten ucuzsa / hedef mevcut fiyattan yüksekse dokunma).
  if (!isAbove && target >= i.currentSalePrice) return null;
  const floor = i.netCostTRY * (1 + (i.minMarginPct || 0) / 100);
  const next = Math.max(target, floor);
  // Geçersiz (0/negatif) fiyat yazma: netCost yoksa floor=0 + hedef negatif → 0 dönerdi; kanal katmanı
  // "reprice>0" şartıyla 0'ı yok sayıp baz fiyatı gönderir, ama DB'de yetim 0-override + sahte "0'a
  // repriced" logu kalırdı (L4). Böyle durumda hiç dokunma.
  if (!(next > 0)) return null;
  // "Altına in" HİÇBİR koşulda mevcut fiyatı YÜKSELTMEZ: marj tabanı (floor) mevcut satıştan
  // yüksekse indirim yapılamaz demektir → dokunma (kullanıcının fiyatını artırma).
  if (!isAbove && next >= i.currentSalePrice) return null;
  return next;
}
