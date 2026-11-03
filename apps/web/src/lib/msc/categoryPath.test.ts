import { describe, it, expect } from "vitest";
import { categoryPath, pickExistingCategories, termName } from "./categoryPath";

describe("categoryPath", () => {
  it("virgüllü feed yolu parçalanır", () => {
    expect(categoryPath("Ciltleme Ürünleri,Ciltleme Makinası,Laminasyon Makinası")).toEqual(["Ciltleme Ürünleri", "Ciltleme Makinası", "Laminasyon Makinası"]);
  });
  it("> ayırıcısı, boşluklar ve tekrarlar", () => {
    expect(categoryPath(" Kırtasiye >  Kalem > Kalem > Tükenmez ")).toEqual(["Kırtasiye", "Kalem", "Tükenmez"]);
  });
  it("tek parça ve boş", () => {
    expect(categoryPath("Toner Kartuşları")).toEqual(["Toner Kartuşları"]);
    expect(categoryPath("")).toEqual([]);
    expect(categoryPath(null)).toEqual([]);
  });
});

describe("pickExistingCategories", () => {
  // Gerçek faksfotokopi verisi: 32 Ciltleme Ürünleri (kök), 135 Ciltleme Makinası (32 altı), 136 Laminasyon Makinası (135 altı),
  // 1563 = eski hatanın açtığı düz kategori.
  const site = [
    { id: 32, name: "Ciltleme Ürünleri", parent: 0 }, { id: 135, name: "Ciltleme Makinası", parent: 32 },
    { id: 136, name: "Laminasyon Makinası", parent: 135 }, { id: 1563, name: "Ciltleme Ürünleri,Ciltleme Makinası,Laminasyon Makinası", parent: 0 },
    { id: 50, name: "Kalem", parent: 49 }, { id: 49, name: "Yazı Gereçleri", parent: 0 }, { id: 51, name: "Tükenmez Kalem", parent: 50 },
    { id: 700, name: "Kalem", parent: 0 },
  ];
  it("ürünün eski düzgün kategorileri geri bulunur (düz kategori seçilmez)", () => {
    expect(pickExistingCategories(categoryPath("Ciltleme Ürünleri,Ciltleme Makinası,Laminasyon Makinası"), site)).toEqual([32, 135, 136]);
  });
  it("sıra tutarsız olsa da aynı ağaçtaki aday seçilir", () => {
    expect(pickExistingCategories(categoryPath("Kalem, Tükenmez Kalem, Yazı Gereçleri"), site)).toEqual([50, 51, 49]);
  });
  it("bulunamayan parça atlanır; hiçbiri yoksa boş", () => {
    expect(pickExistingCategories(["Yazı Gereçleri", "Yok Böyle"], site)).toEqual([49]);
    expect(pickExistingCategories(["Yok"], site)).toEqual([]);
  });
  it("HTML varlıklı adlar", () => {
    expect(termName("Telefon &#8211; Telsiz &amp; Aksesuar")).toBe("Telefon – Telsiz & Aksesuar");
    expect(pickExistingCategories(["Telefon – Telsiz"], [{ id: 9, name: "Telefon &#8211; Telsiz", parent: 0 }])).toEqual([9]);
  });
});
