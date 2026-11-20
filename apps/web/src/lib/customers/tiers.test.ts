import { describe, expect, it } from "vitest";
import { normalizeTiersConfig, DEFAULT_TIERS, tierScopeLabel } from "./tiers";

describe("normalizeTiersConfig", () => {
  it("varsayılan 5 tip %2/3/4/5/7", () => {
    expect(DEFAULT_TIERS.map((t) => t.percent)).toEqual([2, 3, 4, 5, 7]);
  });
  it("yüzdeyi 0–90 arasına sıkıştırır, kapsam yoksa tüm ürünler", () => {
    const c = normalizeTiersConfig({ tiers: [{ id: "t1", name: "A", percent: 150 }, { id: "t2", percent: -3, brands: "Edding, Faber" }] });
    expect(c.tiers[0]).toMatchObject({ percent: 90, all: true });
    expect(c.tiers[1]).toMatchObject({ percent: 0, all: false, brands: ["Edding", "Faber"] });
  });
  it("geçersiz e-posta / olmayan tip ataması atılır, e-posta küçültülür", () => {
    const c = normalizeTiersConfig({ tiers: [{ id: "t1", percent: 2 }], assignments: { "Ali@Firma.com": "t1", "bozuk": "t1", "x@y.com": "t9" } });
    expect(c.assignments).toEqual({ "ali@firma.com": "t1" });
  });
  it("aynı id iki kez gelirse ilki kalır", () => {
    expect(normalizeTiersConfig({ tiers: [{ id: "t1", percent: 2 }, { id: "t1", percent: 5 }] }).tiers).toHaveLength(1);
  });
  it("kapsam özeti", () => {
    expect(tierScopeLabel({ id: "a", name: "a", percent: 2, all: false, categories: ["X"], brands: [], skus: ["1", "2"] })).toBe("1 kategori · 2 ürün");
  });
});
