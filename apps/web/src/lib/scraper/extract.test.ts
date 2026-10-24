import { describe, it, expect } from "vitest";
import { parsePrice, extract, type Selectors } from "./extract";

describe("parsePrice", () => {
  it("TR formatını sayıya çevirir", () => {
    expect(parsePrice("1.234,56 ₺")).toBeCloseTo(1234.56, 2);
    expect(parsePrice("₺89,00")).toBeCloseTo(89, 2);
    expect(parsePrice("2500")).toBeCloseTo(2500, 2);
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("stokta yok")).toBeNull();
  });
});

const html = `<html><body>
  <span class="brand">Uni</span>
  <nav class="bc"><a>Kırtasiye</a><a>Kalem</a></nav>
  <div class="price">₺100,00</div>
  <div class="sale">₺85,50</div>
  <span class="sku">SKU-9</span>
  <div class="stock">Stokta</div>
</body></html>`;

const sels: Selectors = {
  brandSel: ".brand", brandType: "css",
  breadcrumbSel: ".bc a", breadcrumbType: "css",
  priceSel: ".price", priceType: "css",
  salePriceSel: ".sale", salePriceType: "css",
  skuSel: ".sku", skuType: "css",
  stockSel: ".stock", stockType: "css",
};

describe("extract (css)", () => {
  it("alanları çıkarır ve fiyatı normalize eder", () => {
    const r = extract(html, sels);
    expect(r.brand).toBe("Uni");
    expect(r.category).toBe("Kırtasiye › Kalem");
    expect(r.price).toBeCloseTo(100, 2);
    expect(r.salePrice).toBeCloseTo(85.5, 2);
    expect(r.sku).toBe("SKU-9");
    expect(r.stock).toBe("Stokta");
  });
  it("bulunamayan selector null döner (patlamaz)", () => {
    const r = extract(html, { ...sels, priceSel: ".yok" });
    expect(r.price).toBeNull();
  });
});

describe("görsel seçicisi", () => {
  const base = { brandType: "css", breadcrumbType: "css", priceType: "css", salePriceType: "css", skuType: "css", stockType: "css" } as const;
  const html = `<div class="gallery"><img class="main" src="data:image/gif;base64,R0" data-src="/img/kalem-buyuk.jpg"></div>
    <picture id="p"><img srcset="https://cdn.r.com/a-800.jpg 800w, https://cdn.r.com/a-400.jpg 400w"></picture>`;
  it("lazy-load data-src (placeholder data: atlanır), kapsayıcı içi img + srcset ilk aday, XPath @src", () => {
    expect(extract(html, { ...base, imageSel: ".gallery img" }).image).toBe("/img/kalem-buyuk.jpg");
    expect(extract(html, { ...base, imageSel: "#p" }).image).toBe("https://cdn.r.com/a-800.jpg");
    expect(extract(html, { ...base, imageSel: "//div[@class='gallery']/img/@data-src", imageType: "xpath" }).image).toBe("/img/kalem-buyuk.jpg");
    expect(extract(html, { ...base }).image).toBeNull();
  });
});
