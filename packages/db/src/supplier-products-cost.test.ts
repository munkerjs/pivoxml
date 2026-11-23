import { describe, expect, it } from "vitest";
import { shopCostExVat, SHOP_DEFAULT_VAT } from "./supplier-products";

describe("shopCostExVat", () => {
  it("KDV dahil fiyattan KDV'yi ayırır", () => {
    expect(shopCostExVat("120", "included", 20)).toBe("100.0000");
    expect(shopCostExVat(110, "included", 10)).toBe("100.0000");
  });
  it("KDV hariç fiyat olduğu gibi kalır", () => {
    expect(shopCostExVat("99.5", "excluded", 20)).toBe("99.5000");
  });
  it("oran yoksa varsayılan KDV", () => {
    expect(SHOP_DEFAULT_VAT).toBe(20);
    expect(shopCostExVat("120", "included", null)).toBe("100.0000");
  });
  it("boş / geçersiz fiyat null", () => {
    expect(shopCostExVat(null, "included", 20)).toBeNull();
    expect(shopCostExVat("", "included", 20)).toBeNull();
    expect(shopCostExVat("-5", "included", 20)).toBeNull();
  });
});
