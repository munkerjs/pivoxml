import { expect, test } from "vitest";
import { getValues, mapProduct, applyRules, applyFinance, dataHash } from "../src/feeds-pipeline";
import type { MappingRow } from "../src/feeds-mappings";
import type { RuleWithConditions } from "../src/feeds-rules";

const fields = [
  { path: "Product.Name", value: "  kupa  " },
  { path: "Product.Sku", value: "SKU1" },
  { path: "Product.Price", value: "100,50" },
  { path: "Product.Stock", value: "0" },
  { path: "Product.Image[0]", value: "a.jpg" },
  { path: "Product.Image[1]", value: "b.jpg" },
  { path: "Product.Price.@_unit", value: "USD" },
];

function map(over: Partial<MappingRow>): MappingRow {
  return { id: "m", tenantId: "t", feedId: "f", targetField: "x", sourcePath: "", isAttribute: false, multiValueStrategy: "direct", defaultValue: null, transforms: [], required: false, sortOrder: 0, createdAt: new Date(), updatedAt: new Date(), ...over } as MappingRow;
}

test("getValues exact + array", () => {
  expect(getValues(fields, "Product.Sku")).toEqual(["SKU1"]);
  expect(getValues(fields, "Product.Image")).toEqual(["a.jpg", "b.jpg"]);
});

test("mapProduct with transforms, default, images, required-skip", () => {
  const mappings = [
    map({ targetField: "name", sourcePath: "Product.Name", transforms: ["trim", "capitalize_words_tr"] }),
    map({ targetField: "matchValue", sourcePath: "Product.Sku", required: true }),
    map({ targetField: "price", sourcePath: "Product.Price", transforms: ["comma_to_dot", "to_float"] }),
    map({ targetField: "brand", sourcePath: "Product.Brand", defaultValue: "Markasız" }),
    map({ targetField: "images", sourcePath: "Product.Image" }),
    map({ targetField: "currency", sourcePath: "Product.Price.@_unit", isAttribute: true }),
  ];
  const r = mapProduct(fields, mappings)!;
  expect(r.product.name).toBe("Kupa");
  expect(r.product.matchValue).toBe("SKU1");
  expect(r.product.price).toBe("100.5");
  expect(r.product.brand).toBe("Markasız");
  expect(r.product.currency).toBe("USD");
  expect(r.images).toEqual(["a.jpg", "b.jpg"]);

  const req = mapProduct(fields, [map({ targetField: "matchValue", sourcePath: "Product.Missing", required: true })]);
  expect(req).toBeNull();
});

function rule(over: Partial<RuleWithConditions>): RuleWithConditions {
  return { id: "r", tenantId: "t", feedId: "f", name: "r", isActive: true, priority: 0, conditionLogic: "and", actionType: "skip", actionConfig: {}, createdAt: new Date(), updatedAt: new Date(), conditions: [], ...over } as RuleWithConditions;
}

test("applyRules skip + discount", () => {
  const skipR = rule({ actionType: "skip", conditions: [{ sourcePath: "Product.Stock", operator: "eq", compareValue: "0" } as never] });
  expect(applyRules(fields, { price: "100" }, [skipR]).skipped).toBe(true);

  const discR = rule({ actionType: "apply_discount", actionConfig: { field: "price", value: "20" }, conditions: [] });
  expect(applyRules(fields, { price: "100" }, [discR]).product.price).toBe("80");
});

test("applyFinance + dataHash stability", () => {
  expect(applyFinance({ price: "10", currency: "USD" }, "TRY", 32).priceConverted).toBe("320");
  expect(applyFinance({ price: "10", currency: "" }, "TRY", 32).currency).toBe("TRY");
  const a = dataHash({ name: "x", price: "1" }, ["i"]);
  const b = dataHash({ price: "1", name: "x" }, ["i"]);
  expect(a).toBe(b);
});
