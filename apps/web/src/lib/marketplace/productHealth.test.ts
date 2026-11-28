import { describe, expect, it } from "vitest";
import { evaluateHealth, healthScore } from "./productHealth";

const base = { status: "on_sale", title: "Uzun ve açıklayıcı bir ürün başlığı örneği", image: "x", salePrice: 100, quantity: 5, commission: 20, buyboxOrder: 1, buyboxMulti: false, linked: true, pending: false };

describe("productHealth", () => {
  it("sağlıklı", () => { expect(evaluateHealth({ ...base, expectedPrice: 100, expectedQty: 5, costIncVat: 50 })).toEqual([]); });
  it("eşleşmemiş: yalnız içerik kontrolleri", () => { expect(evaluateHealth({ ...base, linked: false, image: null })).toEqual(["no_image", "unlinked"]); });
  it("uyuşmazlık + zarar", () => {
    expect(evaluateHealth({ ...base, expectedPrice: 120, expectedQty: 3, costIncVat: 90 })).toEqual(["stock_mismatch", "price_mismatch", "loss"]);
  });
  it("senkron bekliyorsa uyuşmazlık sayılmaz", () => { expect(evaluateHealth({ ...base, pending: true, expectedPrice: 120, expectedQty: 3 })).toEqual([]); });
  it("ret / buybox", () => { expect(evaluateHealth({ ...base, status: "rejected", buyboxOrder: 2 })).toEqual(["rejected", "buybox_lost"]); });
  it("puan", () => { expect(healthScore([[], ["price_mismatch"], ["loss"], ["short_title"]])).toBe(63); });
});
