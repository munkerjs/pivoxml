import { describe, expect, it } from "vitest";
import { normalizeTempUpdates } from "./msc-temp-changes";

describe("geçici değişiklik değer doğrulama", () => {
  it("adet artışı tam sayı ≥1, ağırlık ≥0 / boş; tekrar eden alan tek", () => {
    expect(normalizeTempUpdates([{ field: "orderIncrement", value: "1" }, { field: "weight", value: "1,5" }])).toEqual([{ field: "orderIncrement", value: "1" }, { field: "weight", value: "1.5" }]);
    expect(normalizeTempUpdates([{ field: "weight", value: "" }])).toEqual([{ field: "weight", value: null }]);
    expect(normalizeTempUpdates([{ field: "orderIncrement", value: "0" }])).toMatch(/tam sayı/);
    expect(normalizeTempUpdates([{ field: "orderIncrement", value: "2.5" }])).toMatch(/tam sayı/);
    expect(normalizeTempUpdates([{ field: "weight", value: "-1" }])).toMatch(/Ağırlık/);
    expect(normalizeTempUpdates([])).toMatch(/alan seçin/);
    expect(normalizeTempUpdates([{ field: "orderIncrement", value: "3" }, { field: "orderIncrement", value: "5" }])).toEqual([{ field: "orderIncrement", value: "3" }]);
  });
});
