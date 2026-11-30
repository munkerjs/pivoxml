import { describe, expect, it } from "vitest";
import { parentAttributes, stripColorFromName, toVariationPatch, variationBody, wooItemPath } from "./variable";

const m = (color: string, stock: number) => ({ color, stock, sku: `S-${color}`, regular: 100, sale: {}, weight: null, dims: null, imageId: 7 });

describe("varyasyonlu ürün gövdeleri", () => {
  it("ana ürün adından rengi çıkarır", () => {
    expect(stripColorFromName("Posca Kalem Mavi 0.7", "Mavi")).toBe("Posca Kalem 0.7");
    expect(stripColorFromName("Defter A4 - Kırmızı", "kırmızı")).toBe("Defter A4");
    expect(stripColorFromName("Mavimsi Kutu", "Mavi")).toBe("Mavimsi Kutu");
  });
  it("Renk niteliği tekil seçenek + stoktaki ilk renk varsayılan", () => {
    const a = parentAttributes([m("Mavi", 0), m("Kırmızı", 3), m(" mavi ", 2)]);
    expect(a.attributes[0].options).toEqual(["Mavi", "Kırmızı"]);
    expect(a.attributes[0].variation).toBe(true);
    expect(a.default_attributes).toEqual([{ name: "Renk", option: "Kırmızı" }]);
  });
  it("varyasyon gövdesi: oluşturmada SKU+görsel, güncellemede yok", () => {
    const c = variationBody(m("Mavi", 0), true);
    expect(c).toMatchObject({ sku: "S-Mavi", image: { id: 7 }, regular_price: "100.00", stock_status: "outofstock", attributes: [{ name: "Renk", option: "Mavi" }] });
    const u = variationBody(m("Mavi", 5), false);
    expect(u.sku).toBeUndefined(); expect(u.image).toBeUndefined(); expect(u.stock_status).toBe("instock");
  });
  it("senkron yamasından ana ürün alanları atılır; yol varyasyona gider", () => {
    expect(toVariationPatch({ name: "x", categories: [], regular_price: "5", images: [], meta_data: [] })).toEqual({ regular_price: "5", meta_data: [] });
    expect(wooItemPath({ wooProductId: 12, wooParentId: 10 })).toBe("/products/10/variations/12");
    expect(wooItemPath({ wooProductId: 12, wooParentId: null })).toBe("/products/12");
  });
});
