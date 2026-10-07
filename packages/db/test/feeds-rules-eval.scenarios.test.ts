import { expect, test, describe } from "vitest";
import { evaluateOperator, ruleMatches, applyRuleAction, OPERATORS, ACTION_TYPES } from "../src/feeds-rules-eval";

// XML/Feed kuralları — çok senaryolu kapsama (kullanıcı isteği: "burada bir hata olmaması gerekiyor").

describe("evaluateOperator — metin operatörleri", () => {
  test("eq/neq", () => {
    expect(evaluateOperator("Acme", "eq", "Acme")).toBe(true);
    expect(evaluateOperator("Acme", "eq", "acme")).toBe(false); // büyük/küçük harf duyarlı
    expect(evaluateOperator("a", "neq", "b")).toBe(true);
  });
  test("contains/not_contains/starts/ends", () => {
    expect(evaluateOperator("Faber Castell", "contains", "Castell")).toBe(true);
    expect(evaluateOperator("Faber", "not_contains", "xyz")).toBe(true);
    expect(evaluateOperator("TR-1234", "starts_with", "TR-")).toBe(true);
    expect(evaluateOperator("image.jpg", "ends_with", ".jpg")).toBe(true);
    expect(evaluateOperator("image.png", "ends_with", ".jpg")).toBe(false);
  });
  test("empty/not_empty boşlukları sayar", () => {
    expect(evaluateOperator("   ", "empty", "")).toBe(true);
    expect(evaluateOperator("", "empty", "")).toBe(true);
    expect(evaluateOperator(" x ", "not_empty", "")).toBe(true);
    expect(evaluateOperator("  ", "not_empty", "")).toBe(false);
  });
  test("in_list/not_in_list — boşlukları trimler", () => {
    expect(evaluateOperator("b", "in_list", "a, b, c")).toBe(true);
    expect(evaluateOperator(" b ", "in_list", "a,b,c")).toBe(true);
    expect(evaluateOperator("z", "not_in_list", "a, b, c")).toBe(true);
    expect(evaluateOperator("a", "not_in_list", "a, b")).toBe(false);
  });
});

describe("evaluateOperator — sayısal operatörler (TR/EN biçim)", () => {
  test("temel karşılaştırmalar", () => {
    expect(evaluateOperator("10", "gt", "5")).toBe(true);
    expect(evaluateOperator("5", "lt", "10")).toBe(true);
    expect(evaluateOperator("3", "gte", "3")).toBe(true);
    expect(evaluateOperator("3", "lte", "3")).toBe(true);
    expect(evaluateOperator("2", "gte", "3")).toBe(false);
  });
  test("TR ondalık virgül", () => {
    expect(evaluateOperator("10,5", "gt", "10")).toBe(true);
    expect(evaluateOperator("9,99", "lt", "10")).toBe(true);
  });
  test("binlik ayırıcılı değerler (regresyon: eski num bunu 1.234'e düşürüyordu)", () => {
    expect(evaluateOperator("1.234,56", "gt", "1000")).toBe(true);  // TR: nokta binlik, virgül ondalık
    expect(evaluateOperator("1,299.00", "gt", "1000")).toBe(true);  // EN: virgül binlik, nokta ondalık
    expect(evaluateOperator("12.345,00", "gt", "10000")).toBe(true);
    // Kurallar feed ayrıştırıcısını (numStrOrNull, money) kullanır: nokta + 3 hane = binlik → 2500.
    expect(evaluateOperator("2.500", "gt", "1000")).toBe(true);
  });
  test("para birimi/harf içeren değer", () => {
    expect(evaluateOperator("199,90 TL", "gte", "199")).toBe(true);
    expect(evaluateOperator("$49.99", "lt", "50")).toBe(true);
  });
  test("sayısal olmayan/boş değer 0 sayılmaz → sayısal koşul eşleşmez", () => {
    expect(evaluateOperator("abc", "gt", "5")).toBe(false);
    expect(evaluateOperator("", "lte", "0")).toBe(false); // eksik stok "0 ≤ 0" gibi yanlış pozitif üretmesin
  });
});

describe("ruleMatches — AND/OR + boş koşul", () => {
  const get = (p: string) => (({ stock: "0", brand: "Acme", price: "1.234,56" }) as Record<string, string>)[p] ?? "";
  test("AND tüm koşullar", () => {
    const c = [
      { sourcePath: "stock", operator: "eq" as const, compareValue: "0" },
      { sourcePath: "brand", operator: "eq" as const, compareValue: "Acme" },
    ];
    expect(ruleMatches(c, "and", get)).toBe(true);
  });
  test("AND biri sağlanmazsa false", () => {
    const c = [
      { sourcePath: "stock", operator: "eq" as const, compareValue: "0" },
      { sourcePath: "brand", operator: "eq" as const, compareValue: "Nike" },
    ];
    expect(ruleMatches(c, "and", get)).toBe(false);
    expect(ruleMatches(c, "or", get)).toBe(true);
  });
  test("binlik ayırıcılı fiyat koşulu", () => {
    expect(ruleMatches([{ sourcePath: "price", operator: "gt", compareValue: "1000" }], "and", get)).toBe(true);
  });
  test("koşul yoksa eşleşir", () => {
    expect(ruleMatches([], "and", get)).toBe(true);
    expect(ruleMatches([], "or", get)).toBe(true);
  });
  test("bilinmeyen alan boş sayılır", () => {
    expect(ruleMatches([{ sourcePath: "yok", operator: "not_empty", compareValue: "" }], "and", get)).toBe(false);
  });
});

describe("applyRuleAction — tüm aksiyonlar + kenar durumlar", () => {
  test("skip", () => {
    const r = applyRuleAction({ price: "100" }, "skip", {});
    expect(r.skip).toBe(true);
    expect(r.product.price).toBe("100"); // ürün korunur
  });
  test("set_value yeni alan açar, mevcut kalır", () => {
    expect(applyRuleAction({ price: "100" }, "set_value", { field: "currency", value: "TRY" }).product.currency).toBe("TRY");
    // field boşsa hiçbir şey değişmez
    expect(applyRuleAction({ price: "100" }, "set_value", { value: "x" }).product).toEqual({ price: "100" });
  });
  test("add_subtract (TR ondalık + boş alan=0)", () => {
    expect(applyRuleAction({ price: "100" }, "add_subtract", { field: "price", value: "-10" }).product.price).toBe("90");
    expect(applyRuleAction({ price: "10,5" }, "add_subtract", { field: "price", value: "0,5" }).product.price).toBe("11");
    expect(applyRuleAction({}, "add_subtract", { field: "price", value: "5" }).product.price).toBe("5"); // boş=0
  });
  test("multiply (çarpan TR ondalık)", () => {
    expect(applyRuleAction({ price: "100" }, "multiply", { field: "price", value: "1,2" }).product.price).toBe("120");
    expect(applyRuleAction({ price: "100" }, "multiply", { field: "price", value: "0" }).product.price).toBe("0");
  });
  test("apply_discount yuvarlar", () => {
    expect(applyRuleAction({ price: "100" }, "apply_discount", { field: "price", value: "25" }).product.price).toBe("75");
    expect(applyRuleAction({ price: "99,99" }, "apply_discount", { field: "price", value: "10" }).product.price).toBe("89.99");
  });
  test("binlik ayırıcılı fiyata indirim", () => {
    expect(applyRuleAction({ price: "1.000,00" }, "apply_discount", { field: "price", value: "10" }).product.price).toBe("900");
  });
});

test("katalog bütünlüğü: operatör/aksiyon anahtarları benzersiz", () => {
  const ops = OPERATORS.map((o) => o.key);
  const acts = ACTION_TYPES.map((a) => a.key);
  expect(new Set(ops).size).toBe(ops.length);
  expect(new Set(acts).size).toBe(acts.length);
});
