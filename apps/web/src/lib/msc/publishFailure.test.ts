import { describe, expect, it } from "vitest";
import { classifyPublishFailure as c } from "./publishFailure";

describe("classifyPublishFailure", () => {
  it("WooCommerce yinelenen SKU", () => {
    expect(c("Geçersiz veya tekrar eden stok kodu (SKU).").kind).toBe("duplicate_sku");
    expect(c("Invalid or duplicated SKU.").kind).toBe("duplicate_sku");
    expect(c("SKU zaten kullanılıyor").fix).toBe("link_sku");
  });
  it("WooCommerce arama tablosu (lookup) hayalet kaydı", () => {
    expect(c("21838 stok kodu arama tablosunda zaten var").kind).toBe("lookup");
    expect(c("The SKU is already present in the lookup table").fix).toBe("repair_lookup");
  });
  it("izin, ağ, doğrulama", () => {
    expect(c("HTTP 401").kind).toBe("auth");
    expect(c("Sorry, you are not allowed to create resources. woocommerce_rest_cannot_create").kind).toBe("auth");
    expect(c("Woo bağlantı hatası: fetch failed").kind).toBe("network");
    expect(c("HTTP 502").kind).toBe("network");
    expect(c("Ürün kaydedildi ancak stok sitede doğrulanamadı; yeniden senkronlanacak.").kind).toBe("verify");
  });
  it("görsel, bilinmeyen", () => {
    expect(c("Error getting remote image https://x/a.jpg").kind).toBe("image");
    expect(c("tuhaf bir şey").kind).toBe("other");
  });
});
