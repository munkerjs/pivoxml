import { describe, expect, it } from "vitest";
import { SUPPLIER_REFRESH_FIELDS, normalizeSupplierRefreshFields, supplierFieldsForPublish } from "./supplierRefreshFields";

describe("normalizeSupplierRefreshFields", () => {
  it("uses all available supplier fields by default", () => {
    expect(normalizeSupplierRefreshFields()).toEqual(SUPPLIER_REFRESH_FIELDS.map((field) => field.key));
  });

  it("keeps only known, unique field keys from an explicit selection", () => {
    expect(normalizeSupplierRefreshFields(["stock", "stock", "unknown", "price"])).toEqual(["price", "stock"]);
  });

  it("allows an empty selection so the action can reject it before changing data", () => {
    expect(normalizeSupplierRefreshFields([])).toEqual([]);
  });
});

describe("supplierFieldsForPublish", () => {
  it("limits site synchronization to supported fields and recalculates price for selected discounts", () => {
    expect(supplierFieldsForPublish(["brand", "discounts", "stock", "customValues"], "trendyol")).toEqual(["stock", "price"]);
    expect(supplierFieldsForPublish(["brand", "category"], "woocommerce")).toEqual(["brand", "category"]);
    expect(supplierFieldsForPublish(["barcode", "modelNo", "unit", "price"], "woocommerce")).toEqual(["price"]);
    expect(supplierFieldsForPublish(["barcode", "modelNo", "unit", "price"], "smartstore")).toEqual(["price", "barcode", "modelNo", "unit"]);
  });
});
