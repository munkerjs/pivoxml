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
  it("M4: marj tabanı mevcut fiyatın ÜSTÜNDEyse 'altına in' fiyatı YÜKSELTMEZ (null)", () => {
    // netCost 95, minMarj %20 → floor 114 > mevcut 100; hedef 90.25 < 100 (indirim gibi görünür) ama
    // floor 114'e çıkarmak 'yalnız indirim' değişmezini ihlal eder → dokunma.
    expect(computeReprice({ netCostTRY: 95, currentSalePrice: 100, minMarginPct: 20, competitorEffective: 95, effectType: "percent_below", effectValue: 5 })).toBeNull();
  });
  it("above: 'üstüne çık' fiyatı yükseltebilir (yalnız indirim kuralı SADECE below'a özgü)", () => {
    // 120*1.05=126, floor 114 altında → 126; mevcut 100'ün üstüne çıkması normaldir.
    expect(computeReprice({ netCostTRY: 95, currentSalePrice: 100, minMarginPct: 20, competitorEffective: 120, effectType: "percent_above", effectValue: 5 })).toBeCloseTo(126, 2);
  });
  it("L4: netCost=0 (fiyatsız ürün) → 0/negatif hesap null döner, 'repriced 0' yazılmaz", () => {
    // netCost 0 → floor 0; fixed_below effectValue 200 > rakip 150 → target -50; max(-50,0)=0 → geçersiz.
    expect(computeReprice({ netCostTRY: 0, currentSalePrice: 100, minMarginPct: 20, competitorEffective: 150, effectType: "fixed_below", effectValue: 200 })).toBeNull();
  });
});
