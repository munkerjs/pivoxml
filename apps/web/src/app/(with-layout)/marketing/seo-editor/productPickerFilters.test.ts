import { describe, expect, it } from "vitest";
import { buildQuickFilters, readQuickFilters } from "./productPickerFilters";

describe("ürün seçimi hızlı filtreleri", () => {
  it("yayın ve metin koşullarını kayıpsız dönüştürür", () => {
    const values = {
      name: "Kazak",
      brand: "Marka",
      category: "Giyim",
      publication: "published" as const,
    };
    expect(readQuickFilters(buildQuickFilters(values))).toEqual(values);
  });
  it.each([
    "published",
    "not_published",
    "draft",
    "initial_pending",
    "sync_pending",
    "removed",
    "failed",
  ] as const)("%s yayın koşulunu korur", publication => {
    const values = { name: "", brand: "", category: "", publication };
    expect(readQuickFilters(buildQuickFilters(values))).toEqual(values);
  });
  it("özel, iç içe veya yinelenen koşulları basitleştirip silmez", () => {
    expect(
      readQuickFilters({ kind: "group", op: "or", children: [] })
    ).toBeNull();
    expect(
      readQuickFilters({
        kind: "group",
        op: "and",
        children: [{ kind: "condition", field: "stock", op: "gt", value: 3 }],
      })
    ).toBeNull();
    expect(
      readQuickFilters({
        kind: "group",
        op: "and",
        children: [
          { kind: "condition", field: "name", op: "contains", value: "a" },
          { kind: "condition", field: "name", op: "contains", value: "b" },
        ],
      })
    ).toBeNull();
    expect(
      readQuickFilters({
        kind: "group",
        op: "and",
        children: [
          {
            kind: "publication",
            channelIds: ["channel"],
            match: "any",
            status: "published",
          },
        ],
      })
    ).toBeNull();
  });
});
