import { describe, expect, it } from "vitest";
import type { SeoSelection } from "@velocity/db";
import {
  isSeoProductSelected,
  setSeoProductsSelected,
} from "./productSelection";
const base: SeoSelection = {
  mode: "explicit",
  filter: { kind: "group", op: "and", children: [] },
  includeIds: ["off-page", "imported"],
  excludeIds: ["excluded"],
};
describe("SEO grid seçimi", () => {
  it("sayfa seçerken diğer sayfa ve içe aktarılan kimlikleri korur, dışlamayı kaldırır", () => {
    const next = setSeoProductsSelected(base, ["a", "excluded", "a"], true);
    expect(next.includeIds).toEqual(["off-page", "imported", "a", "excluded"]);
    expect(next.excludeIds).toEqual([]);
    expect(base.excludeIds).toEqual(["excluded"]);
  });
  it("sayfa seçimini kaldırınca yalnız o sayfayı dışlar", () => {
    const next = setSeoProductsSelected(base, ["off-page", "a"], false);
    expect(next.includeIds).toEqual(["imported"]);
    expect(next.excludeIds).toEqual(["excluded", "off-page", "a"]);
  });
  it("tüm eşleşmeler modunda dışlama önceliklidir; yeniden seçim dışlamayı kaldırır", () => {
    const selection: SeoSelection = { ...base, mode: "all_matching" };
    expect(isSeoProductSelected(selection, "new-page")).toBe(true);
    expect(isSeoProductSelected(selection, "excluded")).toBe(false);
    const next = setSeoProductsSelected(selection, ["excluded"], true);
    expect(next.mode).toBe("all_matching");
    expect(isSeoProductSelected(next, "excluded")).toBe(true);
  });
  it("filtre değişiminde ve kayıtlı plan tekrar açıldığında seçim korunur", () => {
    const saved = JSON.parse(
      JSON.stringify(setSeoProductsSelected(base, ["a"], true))
    ) as SeoSelection;
    const changed: SeoSelection = {
      ...saved,
      filter: { kind: "condition", field: "brand", op: "eq", value: "B" },
    };
    expect(isSeoProductSelected(changed, "a")).toBe(true);
    expect(isSeoProductSelected(changed, "not-selected")).toBe(false);
    expect(setSeoProductsSelected(changed, [], true)).toEqual(changed);
  });
});
