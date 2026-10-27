import { describe, expect, it } from "vitest";
import { TR_PLATES, TR_PROVINCE_NAMES, districtsOf, isValidTckn, trStateCode, trStateName } from "./tr-geo";

describe("tr-geo il kodları", () => {
  it("81 plaka kodunun hepsi il listesindeki bir ada karşılık gelir", () => {
    expect(Object.keys(TR_PLATES)).toHaveLength(81);
    for (const name of Object.values(TR_PLATES)) expect(TR_PROVINCE_NAMES).toContain(name);
    expect(new Set(Object.values(TR_PLATES)).size).toBe(81);
  });
  it("kod ↔ ad dönüşümü", () => {
    expect(trStateName("TR34")).toBe("İstanbul");
    expect(trStateName("tr06")).toBe("Ankara");
    expect(trStateCode("İstanbul")).toBe("TR34");
    expect(trStateCode("istanbul")).toBe("TR34");
    expect(trStateCode("TR35")).toBe("TR35");
    expect(trStateCode("Bilinmeyen")).toBe("");
    expect(districtsOf("İzmir")).toContain("Bornova");
  });
  it("TCKN algoritması", () => {
    expect(isValidTckn("10000000146")).toBe(true);
    expect(isValidTckn("10000000147")).toBe(false);
    expect(isValidTckn("01234567890")).toBe(false);
  });
});
