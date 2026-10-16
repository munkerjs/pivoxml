import { describe, expect, it } from "vitest";
import { normalizeMscBulkUpdates } from "./msc";

const v = (field: Parameters<typeof normalizeMscBulkUpdates>[0][number]["field"], value: string) => normalizeMscBulkUpdates([{ field, value, lock: false }]).values[field];

describe("toplu alan düzenleme — değer dönüşümü", () => {
  it("metin: boş = temizle; ad boş olamaz (NOT NULL → \"\")", () => {
    expect(v("brand", "  Kraf ")).toBe("Kraf");
    expect(v("brand", "")).toBeNull();
    expect(v("name", "")).toBe("");
    expect(v("metaTitle", "Başlık")).toBe("Başlık");
  });
  it("sayılar: virgül ondalık, negatif olamayanlar, kur > 0, kolon sınırı", () => {
    expect(v("listPrice", "12,5")).toBe("12.5");
    expect(v("listPrice", "-5")).toBe("0");
    expect(v("fxRate", "")).toBe("1");
    expect(v("fxRate", "0")).toBe("1");
    expect(v("discount1", "99999")).toBe("9999.99");
    expect(v("weight", "abc")).toBeNull();
    expect(v("supplierMargin", "-10")).toBe("-10");
  });
  it("tam sayılar: adet artışı en az 1, teslim süresi boşsa temizle", () => {
    expect(v("orderIncrement", "0")).toBe(1);
    expect(v("deliveryDays", "")).toBeNull();
    expect(v("deliveryDays", "3")).toBe(3);
  });
  it("evet/hayır, seçenekler, anahtar kelimeler", () => {
    expect(v("published", "true")).toBe(true);
    expect(v("askPriceWhenOutOfStock", "")).toBe(false);
    expect(v("costCurrency", "USD")).toBe("USD");
    expect(v("costCurrency", "XYZ")).toBe("TRY");
    expect(v("marginType", "fixed")).toBe("fixed");
    expect(v("marginType", "")).toBe("percent");
    expect(v("metaKeywords", "toner, hp ,toner,\nlazer")).toEqual(["toner", "hp", "lazer"]);
  });
  it("kilit yalnız istenen alanlar; bilinmeyen alan yok sayılır", () => {
    const r = normalizeMscBulkUpdates([{ field: "brand", value: "X", lock: true }, { field: "hack" as never, value: "1", lock: true }]);
    expect(r.values).toEqual({ brand: "X" });
    expect(r.lockFields).toEqual(["brand"]);
  });
});
