import { describe, it, expect } from "vitest";
import { applyPricingRules, ruleMatches, type PrRule, type PrProduct } from "./pricingRules";

const rule = (over: Partial<PrRule>): PrRule => ({
  id: "r", name: "r", channelIds: [], conditionLogic: "and", effectType: "percent",
  effectValue: "10", priority: 1, isActive: true, conditions: [], ...over,
});
const prod = (over: Partial<PrProduct>): PrProduct => ({ sku: "", category: "", brand: "", name: "", ...over });

describe("in_list — çoklu (virgüllü) kategori eşleşmesi", () => {
  const catInList = rule({ conditions: [{ field: "category", operator: "in_list", value: "Klasör, Büro Klasörü, Karton Klasör, Halkalı Klasör" }] });

  it("ürünün kategorisi virgüllü çoklu ise, parçalarından biri listede varsa EŞLEŞİR (asıl düzeltme)", () => {
    expect(ruleMatches(catInList, prod({ category: "Dosyalama ve Org.,Klasör,Büro Klasörü" }))).toBe(true);
  });
  it("tek-değerli kategori davranışı AYNI kalır (geriye uyumlu)", () => {
    expect(ruleMatches(catInList, prod({ category: "Klasör" }))).toBe(true);
    expect(ruleMatches(catInList, prod({ category: "Büro Klasörü" }))).toBe(true);
  });
  it("hiçbir parça listede yoksa eşleşmez", () => {
    expect(ruleMatches(catInList, prod({ category: "Dosyalama ve Org.,Kalem,Silgi" }))).toBe(false);
    expect(ruleMatches(catInList, prod({ category: "Kalem" }))).toBe(false);
  });
  it("TR büyük/küçük harf ve boşluk normalize edilir", () => {
    expect(ruleMatches(catInList, prod({ category: "ofis , KLASÖR ,  büro klasörü" }))).toBe(true);
  });
  it("not_in_list: ürünün parçalarından biri listedeyse FALSE (listede yok değil)", () => {
    const notIn = rule({ conditions: [{ field: "category", operator: "not_in_list", value: "Klasör,Büro Klasörü" }] });
    expect(ruleMatches(notIn, prod({ category: "Dosyalama,Klasör" }))).toBe(false); // Klasör listede → "yok" değil
    expect(ruleMatches(notIn, prod({ category: "Dosyalama,Kalem" }))).toBe(true);   // hiçbiri listede değil
  });
});

describe("SKU 268926 senaryosu: iki kural üst üste (bileşik) uygulanır", () => {
  const kraf = rule({ id: "kraf", name: "Kraf Marka", effectValue: "14",
    conditions: [{ field: "brand", operator: "eq", value: "Kraf" }] });
  const klasor = rule({ id: "klasor", name: "Klasör Ekstra", effectValue: "24", conditions: [
    { field: "brand", operator: "in_list", value: "Kraf,Leitz,Esselte" },
    { field: "category", operator: "in_list", value: "Klasör,Büro Klasörü,Karton Klasör,Halkalı Klasör" },
  ] });
  const p = prod({ brand: "Kraf", category: "Dosyalama ve Org.,Klasör,Büro Klasörü" });

  it("düzeltme sonrası HER İKİ kural da eşleşir ve bileşik uygulanır (×1.14 × 1.24)", () => {
    const r = applyPricingRules(66, p, [kraf, klasor], null);
    expect(r.applied.map((a) => a.id).sort()).toEqual(["klasor", "kraf"]);
    expect(r.finalExVat).toBeCloseTo(66 * 1.14 * 1.24, 2); // ≈ 93.30 (KDV hariç)
  });
  it("kanal filtresi: farklı kanal kuralı uygulanmaz", () => {
    const other = rule({ id: "o", channelIds: ["CH-OTHER"], effectValue: "50",
      conditions: [{ field: "brand", operator: "eq", value: "Kraf" }] });
    const r = applyPricingRules(66, p, [other], "CH-THIS");
    expect(r.finalExVat).toBe(66);
    expect(r.applied).toHaveLength(0);
  });
});

describe("çoklu-site kapsamı (channelIds)", () => {
  const multi = (over: Partial<PrRule> = {}) => rule({
    id: "m", effectValue: "10", conditions: [{ field: "brand", operator: "eq", value: "Kraf" }], ...over,
  });
  const p = prod({ brand: "Kraf" });

  it("channelIds içindeki HER siteye uygulanır", () => {
    const r = multi({ channelIds: ["A", "B"] });
    expect(applyPricingRules(100, p, [r], "A").applied).toHaveLength(1);
    expect(applyPricingRules(100, p, [r], "B").applied).toHaveLength(1);
  });
  it("channelIds DIŞINDAKİ siteye uygulanmaz", () => {
    const r = multi({ channelIds: ["A", "B"] });
    expect(applyPricingRules(100, p, [r], "C").applied).toHaveLength(0);
  });
  it("boş channelIds = tüm siteler (her kanala + kanalsız çağrıya uygulanır)", () => {
    const r = multi({ channelIds: [] });
    expect(applyPricingRules(100, p, [r], "A").applied).toHaveLength(1);
    expect(applyPricingRules(100, p, [r], null).applied).toHaveLength(1);
  });
});
