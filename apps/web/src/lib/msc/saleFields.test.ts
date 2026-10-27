import { describe, expect, it } from "vitest";
import { saleFields } from "./publishCore";

const now = new Date("2026-10-27T12:00:00Z");
describe("indirim alanları (Merchant: sahte indirim yok)", () => {
  it("geçerli indirim tarihleriyle gider", () => {
    expect(saleFields({ saleEnabled: true, salePercent: "10", saleFrom: new Date("2026-10-01"), saleTo: new Date("2026-11-01") }, 200, now))
      .toEqual({ sale_price: "180.00", date_on_sale_from_gmt: "2026-10-01T00:00:00", date_on_sale_to_gmt: "2026-11-01T00:00:00" });
  });
  it("süresi bitmiş / kapalı / geçersiz indirim temizlenir", () => {
    const clear = { sale_price: "" };
    expect(saleFields({ saleEnabled: true, salePercent: "10", saleFrom: null, saleTo: new Date("2026-10-20") }, 200, now)).toEqual(clear);
    expect(saleFields({ saleEnabled: false, salePercent: "10", saleFrom: null, saleTo: null }, 200, now)).toEqual(clear);
    expect(saleFields({ saleEnabled: true, salePercent: "150", saleFrom: null, saleTo: null }, 200, now)).toEqual(clear);
  });
});

import { cardGtin } from "./publishCore";
describe("kart GTIN doğrulama", () => {
  it("geçerli EAN-13 / kontrol hanesi hatalı / kısa", () => {
    expect(cardGtin("8680272185456")).toBe("8680272185456");
    expect(cardGtin("8680272185457")).toBe("");
    expect(cardGtin("12345")).toBe("");
    expect(cardGtin(null)).toBe("");
  });
});
