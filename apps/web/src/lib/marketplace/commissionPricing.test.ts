import { describe, expect, it } from "vitest";
import { commissionPrice, markupFor, normalizeCommissionPricing } from "./commissionPricing";

const s = normalizeCommissionPricing({ enabled: true, marginPct: 20, shippingFee: 30, defaultCommissionPct: 20 });

describe("commissionPricing", () => {
  it("formül", () => {
    // 100 × 1,2 × 1,2 = 144 + 30 = 174 / 0,8 = 217,5
    expect(commissionPrice({ costExVat: 100, vatRate: 20, commissionPct: 20 }, s)).toBe(217.5);
  });
  it(",90 yuvarlama", () => {
    const r = { ...s, rounding: "90" as const };
    expect(commissionPrice({ costExVat: 100, vatRate: 20, commissionPct: 20 }, r)).toBe(217.9);
    expect(commissionPrice({ costExVat: 100, vatRate: 20, commissionPct: 20.2 }, r)).toBe(218.9); // 218,05 → 218,90
  });
  it("hesaplanamaz", () => {
    expect(commissionPrice({ costExVat: 0, vatRate: 20, commissionPct: 20 }, s)).toBeNull();
    expect(commissionPrice({ costExVat: 10, vatRate: 20, commissionPct: 95 }, s)).toBeNull();
  });
  it("marj", () => {
    expect(markupFor(217.5, 150)).toBe(45);
    expect(markupFor(10, 100)).toBe(-50);
    expect(markupFor(100, 0)).toBeNull();
  });
  it("normalize", () => { expect(normalizeCommissionPricing({ marginPct: "x", rounding: "a" })).toMatchObject({ enabled: false, marginPct: 15, rounding: "none" }); });
});
