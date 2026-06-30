import { expect, test } from "vitest";
import { evaluateOperator, ruleMatches, applyRuleAction } from "../src/feeds-rules-eval";

test("operators", () => {
  expect(evaluateOperator("abc", "contains", "b")).toBe(true);
  expect(evaluateOperator("abc", "not_contains", "z")).toBe(true);
  expect(evaluateOperator("10", "gt", "5")).toBe(true);
  expect(evaluateOperator("3", "lte", "3")).toBe(true);
  expect(evaluateOperator("a", "in_list", "a, b, c")).toBe(true);
  expect(evaluateOperator("x", "not_in_list", "a, b")).toBe(true);
  expect(evaluateOperator("", "empty", "")).toBe(true);
  expect(evaluateOperator("v", "not_empty", "")).toBe(true);
  expect(evaluateOperator("ABC", "starts_with", "AB")).toBe(true);
});

test("ruleMatches and/or", () => {
  const get = (p: string) => ({ stock: "0", brand: "Acme" }[p] ?? "");
  const conds = [
    { sourcePath: "stock", operator: "eq" as const, compareValue: "0" },
    { sourcePath: "brand", operator: "eq" as const, compareValue: "Nike" },
  ];
  expect(ruleMatches(conds, "and", get)).toBe(false);
  expect(ruleMatches(conds, "or", get)).toBe(true);
  expect(ruleMatches([], "and", get)).toBe(true);
});

test("applyRuleAction", () => {
  expect(applyRuleAction({ price: "100" }, "skip", {}).skip).toBe(true);
  expect(applyRuleAction({ price: "100" }, "set_value", { field: "currency", value: "TRY" }).product.currency).toBe("TRY");
  expect(applyRuleAction({ price: "100" }, "add_subtract", { field: "price", value: "-10" }).product.price).toBe("90");
  expect(applyRuleAction({ price: "100" }, "multiply", { field: "price", value: "1.2" }).product.price).toBe("120");
  expect(applyRuleAction({ price: "100" }, "apply_discount", { field: "price", value: "25" }).product.price).toBe("75");
});
