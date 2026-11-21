import { describe, expect, it } from "vitest";
import { findSiteAdjustRule, siteAdjustEffect, siteAdjustPreview, siteAdjustName, SITE_ADJUST_PRIORITY } from "./siteAdjust";
import { applyPricingRules, type PrRule } from "./pricingRules";

const rule = (o: Partial<PrRule>): PrRule => ({ id: "r", name: siteAdjustName("274107", "Faks"), channelIds: ["faks"], conditionLogic: "and",
  effectType: "fixed", effectValue: -1, priority: SITE_ADJUST_PRIORITY, isActive: true, conditions: [{ field: "sku", operator: "eq", value: "274107" }], ...o });

describe("siteAdjust", () => {
  it("doğru siteyi ve SKU'yu bulur; marka kuralını ayar sanmaz", () => {
    const brand = rule({ id: "b", name: "Kraf Marka Kâr Marjı", conditions: [{ field: "brand", operator: "eq", value: "Kraf" }] });
    const other = rule({ id: "o", channelIds: ["lider"] });
    expect(findSiteAdjustRule([brand, other, rule({})], "274107", "faks")?.id).toBe("r");
    expect(findSiteAdjustRule([brand, other], "274107", "faks")).toBeNull();
    expect(findSiteAdjustRule([rule({})], "", "faks")).toBeNull();
  });

  it("hedef fiyat: KDV dahil 2.405 → ayar sonrası tam 2.405", () => {
    const e = siteAdjustEffect("target", 2405, 2406.48, 20)!;
    expect(e.effectType).toBe("fixed");
    expect(siteAdjustPreview(e, 2406.48, 20)).toBeCloseTo(2405, 1);
  });

  it("tutar KDV dahil girilir, kurala KDV hariç yazılır", () => {
    expect(siteAdjustEffect("amount", -12, 1000, 20)).toEqual({ effectType: "fixed", effectValue: -10 });
    expect(siteAdjustEffect("percent", -1.5, 1000, 20)).toEqual({ effectType: "percent", effectValue: -1.5 });
    expect(siteAdjustEffect("percent", -100, 1000, 20)).toBeNull();
    expect(siteAdjustEffect("target", 0, 1000, 20)).toBeNull();
  });

  it("fiyat motorunda yalnız ilgili sitede ve marka kuralından SONRA uygulanır", () => {
    const ctx = { sku: "274107", category: "", brand: "Kraf", name: "" };
    const brand: PrRule = { ...rule({ id: "b", name: "Marka", channelIds: [], priority: 100, effectType: "percent", effectValue: 10, conditions: [{ field: "brand", operator: "eq", value: "Kraf" }] }) };
    const adj = rule({ effectType: "percent", effectValue: -1 });
    expect(applyPricingRules(100, ctx, [adj, brand], "faks").finalExVat).toBeCloseTo(108.9, 6);
    expect(applyPricingRules(100, ctx, [adj, brand], "lider").finalExVat).toBeCloseTo(110, 6);
    expect(applyPricingRules(100, { ...ctx, sku: "274108" }, [adj, brand], "faks").finalExVat).toBeCloseTo(110, 6);
  });
});
