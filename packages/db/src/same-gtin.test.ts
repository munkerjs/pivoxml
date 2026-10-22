import { describe, it, expect } from "vitest";
import { sameGtin } from "./msc";

describe("sameGtin", () => {
  it("EAN-13 baştaki 0 = UPC-12", () => expect(sameGtin("0196068029999", "196068029999")).toBe(true));
  it("boşluklar yok sayılır", () => expect(sameGtin(" 8690000000001 ", "8690000000001")).toBe(true));
  it("farklı barkod", () => expect(sameGtin("8690000000001", "8690000000002")).toBe(false));
  it("yalnız sıfır/boş eşleşmez", () => expect(sameGtin("000", "0")).toBe(false));
});
