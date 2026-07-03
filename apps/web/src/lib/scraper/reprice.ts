export interface RepriceInput {
  competitorEffective: number;
  netCostTRY: number;
  currentSalePrice: number;
  effectType: "percent_below" | "fixed_below";
  effectValue: number;
  minMarginPct: number;
}

/** Rakip fiyatına göre yeni satış fiyatı; marj tabanı korunur. Gerek yoksa null. */
export function computeReprice(i: RepriceInput): number | null {
  if (!(i.competitorEffective > 0)) return null;
  const target = i.effectType === "percent_below"
    ? i.competitorEffective * (1 - (i.effectValue || 0) / 100)
    : i.competitorEffective - (i.effectValue || 0);
  if (target >= i.currentSalePrice) return null;
  const floor = i.netCostTRY * (1 + (i.minMarginPct || 0) / 100);
  return Math.max(target, floor);
}
