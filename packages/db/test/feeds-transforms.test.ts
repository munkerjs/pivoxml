import { expect, test } from "vitest";
import { applyTransform, applyTransforms, applyMultiValue, combineValues, normalizeVatRate } from "../src/feeds-transforms";

test("Turkish case transforms", () => {
  expect(applyTransform("istanbul", "uppercase_tr")).toBe("İSTANBUL");
  expect(applyTransform("IRMAK", "lowercase_tr")).toBe("ırmak");
  expect(applyTransform("ahmet yılmaz", "capitalize_words_tr")).toBe("Ahmet Yılmaz");
});

test("html + numeric transforms", () => {
  expect(applyTransform("<b>Merhaba</b> dünya", "strip_html")).toBe("Merhaba dünya");
  expect(applyTransform("12,3456", "round2")).toBe("12.35");
  expect(applyTransform("₺ 1.234", "strip_currency_symbols")).toBe("1.234");
  expect(applyTransform("", "default_zero")).toBe("0");
  expect(applyTransforms(" 12,5 ", ["trim", "comma_to_dot", "to_int"])).toBe("12");
});

test("slugify", () => {
  expect(applyTransform("Çelik Şişe Ürünü", "slugify")).toBe("celik-sise-urunu");
});

test("multi-value strategies", () => {
  expect(applyMultiValue(["a", "b", "c"], "first")).toBe("a");
  expect(applyMultiValue(["a", "b", "c"], "last")).toBe("c");
  expect(applyMultiValue(["a", "b"], "concat")).toBe("a, b");
  expect(applyMultiValue(["1", "2", "3"], "sum")).toBe("6");
  expect(applyMultiValue(["2", "4"], "average")).toBe("3");
  expect(applyMultiValue(["5", "1", "9"], "max")).toBe("9");
  expect(applyMultiValue(["5", "1", "9"], "count")).toBe("3");
});

test("combineValues — çok yolu birleştirme", () => {
  expect(combineValues(["3", "5", "2"], "sum")).toBe("10");
  expect(combineValues(["3", "5", "2"], "average")).toBe("3.3333333333333335");
  expect(combineValues(["3", "5", "2"], "max")).toBe("5");
  expect(combineValues(["3", "5", "2"], "min")).toBe("2");
  expect(combineValues(["a", "b", "c"], "join", " - ")).toBe("a - b - c");
  expect(combineValues(["a", "", "c"], "join", ",")).toBe("a,c"); // boşlar atlanır
});

test("normalizeVatRate — farklı formatlar otomatik", () => {
  expect(normalizeVatRate("%20")).toBe("20");
  expect(normalizeVatRate("20")).toBe("20");
  expect(normalizeVatRate("1")).toBe("1");       // %1 KDV geçerli, bozulmaz
  expect(normalizeVatRate("%1")).toBe("1");
  expect(normalizeVatRate("20,0")).toBe("20");
  expect(normalizeVatRate("0.20")).toBe("20");   // 0–1 arası oran → yüzde
  expect(normalizeVatRate("0,18")).toBe("18");
  expect(normalizeVatRate(" % 8 ")).toBe("8");
  expect(normalizeVatRate("")).toBeNull();
  expect(normalizeVatRate(null)).toBeNull();
  expect(normalizeVatRate("abc")).toBeNull();
});

test("parseCombinedDiscounts: zincirleme iskontoyu ayırır", async () => {
  const { parseCombinedDiscounts } = await import("../src/feeds-transforms");
  expect(parseCombinedDiscounts("%5+%9")).toEqual(["5", "9"]);
  expect(parseCombinedDiscounts("5+9")).toEqual(["5", "9"]);
  expect(parseCombinedDiscounts("%20 + %5 + %3")).toEqual(["20", "5", "3"]);
  expect(parseCombinedDiscounts("%5/%9")).toEqual(["5", "9"]);
  // Virgül AYRAÇ DEĞİL → ondalık: %5,5 tek kademedir
  expect(parseCombinedDiscounts("%5,5+%9")).toEqual(["5.5", "9"]);
  // 0/negatif/çöp atılır, en fazla 5 kademe
  expect(parseCombinedDiscounts("%0+%9")).toEqual(["9"]);
  expect(parseCombinedDiscounts("1+2+3+4+5+6")).toEqual(["1", "2", "3", "4", "5"]);
  expect(parseCombinedDiscounts("")).toEqual([]);
  expect(parseCombinedDiscounts(null)).toEqual([]);
});

test("discountTargetConflict: birleşik ile tek tek iskonto birlikte eşlenemez", async () => {
  const { discountTargetConflict } = await import("../src/feeds-transforms");
  // Birleşik eşliyse → İskonto 1..5 engellenir
  expect(discountTargetConflict("discount1", ["discountsCombined"])).toBe(true);
  expect(discountTargetConflict("discount5", ["discountsCombined"])).toBe(true);
  // Tek tek iskonto varsa → Birleşik engellenir
  expect(discountTargetConflict("discountsCombined", ["discount3"])).toBe(true);
  // Çakışma yoksa serbest
  expect(discountTargetConflict("discount1", ["name", "price"])).toBe(false);
  expect(discountTargetConflict("discountsCombined", ["name", "price"])).toBe(false);
  // İskonto dışı alanlar hiç etkilenmez
  expect(discountTargetConflict("price", ["discountsCombined"])).toBe(false);
});
