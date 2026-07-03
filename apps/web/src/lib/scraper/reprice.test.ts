import { describe, it, expect } from "vitest";
import { computeReprice } from "./reprice";

const base = { netCostTRY: 100, currentSalePrice: 200, minMarginPct: 20 };

describe("computeReprice", () => {
  it("percent_below: rakibin %5 altı", () => {
    expect(computeReprice({ ...base, competitorEffective: 180, effectType: "percent_below", effectValue: 5 })).toBeCloseTo(171, 2);
  });
  it("fixed_below: rakip − 10₺", () => {
    expect(computeReprice({ ...base, competitorEffective: 180, effectType: "fixed_below", effectValue: 10 })).toBeCloseTo(170, 2);
  });
  it("marj tabanının altına inmez", () => {
    expect(computeReprice({ ...base, competitorEffective: 180, effectType: "percent_below", effectValue: 50 })).toBeCloseTo(120, 2);
  });
  it("rakip bizden pahalıysa null (dokunma)", () => {
    expect(computeReprice({ ...base, competitorEffective: 250, effectType: "percent_below", effectValue: 5 })).toBeNull();
  });
  it("rakip fiyatı 0/negatifse null", () => {
    expect(computeReprice({ ...base, competitorEffective: 0, effectType: "percent_below", effectValue: 5 })).toBeNull();
  });
});
