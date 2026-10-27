import { describe, expect, it } from "vitest";
import { computeMscPricing } from "./pricing";
import { applyPricingRules } from "./pricingRules";
// Grid fiyat ters çözümü (inlineEditManualMsc ile aynı ikili arama) — farklı marj tiplerinde hedefi tutturur.
const inc = (lp: number, mt: "percent" | "fixed" | "multiplier", mv: number) => {
  const p = computeMscPricing({ listPrice: lp, fxRate: 1, discounts: [10, 0, 0, 0, 0], supplierMargin: 0, marginValue: mv, marginType: mt, vatRate: 20, extraShipping: 0 });
  return applyPricingRules(p.saleExVatTRY, { sku: "", category: "", brand: "", name: "" }, []).finalExVat * 1.2;
};
const solve = (target: number, f: (lp: number) => number) => {
  let lo = 0, hi = Math.max(target, 1);
  for (let i = 0; i < 40 && f(hi) < target; i++) hi *= 2;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (f(mid) < target) lo = mid; else hi = mid; }
  return Number(hi.toFixed(4));
};
describe("satış fiyatından ham fiyat", () => {
  it.each([["percent", 5], ["fixed", 30], ["multiplier", 1.4]] as const)("%s marj", (mt, mv) => {
    for (const target of [9.99, 473.41, 15302.03]) {
      // Sabit marjda maliyet 0 iken bile fiyat marjdan düşük olamaz → ulaşılamayan hedefte eylem hata döndürür.
      if (inc(0, mt, mv) > target) continue;
      const lp = solve(target, (x) => inc(x, mt, mv));
      expect(Math.abs(inc(lp, mt, mv) - target)).toBeLessThan(0.01);
    }
  });
});
