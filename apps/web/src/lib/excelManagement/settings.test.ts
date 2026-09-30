import { describe, it, expect } from "vitest";
import { validateExcelSettings } from "./settings";
const base = {
  vatIncluded: true,
  fullSnapshot: true,
  defaultVat: 0,
  currency: "EUR",
  fxRate: 40,
  marginType: "percent",
  priceMode: "file",
  ruleLogic: "all",
  rules: [],
  mapping: { code: "STOKKODU", stock: "STOK ADET" },
  unitMultipliers: { pkt: 12 },
};
describe("Excel profile validation", () => {
  it("validates the checkout guard without coercing false or string values", () => {
    expect(validateExcelSettings(base).checkoutGuard).toBe(true);
    expect(validateExcelSettings({ ...base, checkoutGuard: false }).checkoutGuard).toBe(false);
    expect(() => validateExcelSettings({ ...base, checkoutGuard: "false" })).toThrow();
  });
  it("preserves explicit zero VAT, foreign exchange and arbitrary mapped headers", () => {
    expect(validateExcelSettings(base)).toMatchObject({
      defaultVat: 0,
      fxRate: 40,
      mapping: { code: "STOKKODU", stock: "STOK ADET" },
      unitMultipliers: { PKT: 12 },
    });
  });
  it("supports matchedSku selection without treating it as a column name", () => {
    expect(
      validateExcelSettings({ ...base, matchField: "matchedSku" })
    ).toMatchObject({
      matchField: "matchedSku",
      mapping: { code: "STOKKODU" },
    });
  });
  it("rejects negative or fractional stock guards", () => {
    expect(() => validateExcelSettings({ ...base, safetyStock: -1 })).toThrow();
    expect(() => validateExcelSettings({ ...base, salesQuota: 1.5 })).toThrow();
  });
  it("rejects invalid rule effects and malformed units", () => {
    expect(() =>
      validateExcelSettings({
        ...base,
        rules: [
          { field: "stock", operator: "gte", effect: "delete", value: "10" },
        ],
      })
    ).toThrow();
    expect(() =>
      validateExcelSettings({ ...base, unitMultipliers: { PKT: 0 } })
    ).toThrow();
  });
  it("treats zero optional fallback as unset without allowing a zero offer cost override", () => {
    expect(validateExcelSettings({ ...base, defaultCost: 0 }).defaultCost).toBeNull();
    expect(() => validateExcelSettings({ ...base, defaultCost: -1 })).toThrow();
    expect(() => validateExcelSettings({ ...base, costOverride: 0 })).toThrow();
  });
  it("supports explicit cost fallback and removable override", () => {
    expect(
      validateExcelSettings({ ...base, defaultCost: 100, costOverride: null })
    ).toMatchObject({ defaultCost: 100, costOverride: null });
  });
});
