import { describe, it, expect } from "vitest";
import { buildCategoryTree, filterCategoryTree, splitCategory } from "./categoryTree";

describe("categoryTree", () => {
  it("splits comma / > / | separated categories, keeps '/' inside names", () => {
    expect(splitCategory("YAPI GEREÇLERİ,Elektrik Ürünleri,Prizler")).toEqual(["YAPI GEREÇLERİ", "Elektrik Ürünleri", "Prizler"]);
    expect(splitCategory(" Ev >  Mutfak > Bardak ")).toEqual(["Ev", "Mutfak", "Bardak"]);
    expect(splitCategory("Kağıt/Karton,,A4")).toEqual(["Kağıt/Karton", "A4"]);
  });
  it("builds a merged tree with cumulative counts", () => {
    const t = buildCategoryTree([
      { category: "Tüketim Ürünleri,toner Kartuşları", count: 5 },
      { category: "Tüketim Ürünleri > Mürekkepler", count: 2 },
      { category: "YAPI GEREÇLERİ,Elektrik Ürünleri,Prizler", count: 3 },
      { category: "Tüketim Ürünleri", count: 1 },
    ]);
    expect(t.map((n) => [n.name, n.count])).toEqual([["Tüketim Ürünleri", 8], ["YAPI GEREÇLERİ", 3]]);
    expect(t[0].children.map((n) => n.path)).toEqual(["Tüketim Ürünleri>Mürekkepler", "Tüketim Ürünleri>toner Kartuşları"]);
    expect(t[1].children[0].children[0].path).toBe("YAPI GEREÇLERİ>Elektrik Ürünleri>Prizler");
  });
  it("filters keeping ancestors", () => {
    const t = buildCategoryTree([{ category: "A,B,Priz", count: 1 }, { category: "C,D", count: 1 }]);
    const f = filterCategoryTree(t, "priz");
    expect(f).toHaveLength(1);
    expect(f[0].children[0].children[0].name).toBe("Priz");
  });
});
