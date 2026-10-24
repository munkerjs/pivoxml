import { describe, it, expect } from "vitest";
import { namePack, compPackOf, scaleToOurPack } from "./pack";

describe("rakip paket/birim normalizasyonu", () => {
  it("paket adedi addan ve URL'den", () => {
    expect(namePack("Faber Kurşun Kalem 6'lı Kutu")).toBe(6);
    expect(compPackOf({ url: "https://r.com/sarff-kart-kabi-siyah-50-li" })).toBe(50);
    expect(compPackOf({ url: "https://r.com/x", compName: "Kalem Tekli" })).toBe(1);
    expect(compPackOf({ url: "https://r.com/x-50-li", compPack: 12 })).toBe(12);
  });
  it("biz 6'lı ₺30, rakip tekli ₺4 → bizim pakete ₺24 (rakip ucuz)", () => {
    expect(scaleToOurPack(4, 1, 6, 30)).toMatchObject({ price: 24, unit: 4, normalized: true });
  });
  it("rakip 50'li ₺220, biz tekli ₺5 → ₺4,40", () => {
    expect(scaleToOurPack(220, 50, 1, 5).price).toBeCloseTo(4.4);
  });
  it("adda adet yazmıyor ama aynı paket: ham fiyat bizimkine yakın → çevrilmez (otomatik fiyatı şişirmez)", () => {
    const r = scaleToOurPack(118, 1, 12, 120); // biz "12'li Kutu" ₺120, rakip adında adet yok ₺118
    expect(r.normalized).toBe(false);
    expect(r.price).toBe(118);
  });
  it("paket aynıysa dokunulmaz", () => {
    expect(scaleToOurPack(50, 6, 6, 40)).toMatchObject({ price: 50, normalized: false });
  });
});
