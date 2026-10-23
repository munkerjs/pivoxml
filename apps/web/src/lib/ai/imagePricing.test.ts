import { describe, it, expect } from "vitest";
import { IMAGE_PRICE_ITEMS, sanitizePriceMap, shownPrice } from "./imagePricing";

describe("görsel fiyatları", () => {
  it("ortak model tek satır, kullanıldığı yerler birleşik", () => {
    const pro = IMAGE_PRICE_ITEMS.find((x) => x.id === "fal:nano-banana-pro")!;
    expect(pro.usedIn).toEqual(["Görsel Stüdyosu", "Banner Yönetimi"]);
    expect(IMAGE_PRICE_ITEMS.filter((x) => x.id === "fal:nano-banana-pro")).toHaveLength(1);
    expect(IMAGE_PRICE_ITEMS.some((x) => x.id === "esrgan")).toBe(true);
  });
  it("gösterilen fiyat: yönetim fiyatı yoksa gerçek maliyet", () => {
    expect(shownPrice("fal:nano-banana-pro", 0.15, { "fal:nano-banana-pro": 0.25 })).toBe(0.25);
    expect(shownPrice("fal:nano-banana", 0.039, {})).toBe(0.039);
  });
  it("harita temizleme: bilinmeyen/negatif/boş atılır", () => {
    expect(sanitizePriceMap({ "fal:nano-banana": "0.06", yok: 1, "fal:nano-banana-pro": -1, esrgan: "" })).toEqual({ "fal:nano-banana": 0.06 });
  });
});
