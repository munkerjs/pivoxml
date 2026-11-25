import { describe, expect, it } from "vitest";
import { numStrOrNull } from "./feeds-pipeline";

describe("feed stok '+500'", () => {
  it("ürün stoğuna sayı olarak yazılır", () => {
    expect(numStrOrNull("+500", { money: true })).toBe("500");
    expect(numStrOrNull("500+", { money: true })).toBe("500");
    expect(numStrOrNull(">500", { money: true })).toBe("500");
  });
});
