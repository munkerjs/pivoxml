import { describe, expect, it } from "vitest";
import { planManualStockDebit, shouldDebitOrderStock } from "../src/manual-stock-plan";

const epoch = new Date("2026-09-29T09:00:00Z");
const base = { quantity: 3, accounted: 0, orderDate: new Date("2026-09-29T10:00:00Z"), mscStock: 20, mscLocked: true, mscEpoch: epoch, extraStock: 0, extraEpoch: epoch };
describe("manual stock debit", () => {
  it("decrements locked stock once and only charges later quantity increases", () => {
    expect(planManualStockDebit(base)).toEqual({ accounted: 3, mscDebit: 3, extraDebit: 0 });
    expect(planManualStockDebit({ ...base, accounted: 3 })).toEqual({ accounted: 3, mscDebit: 0, extraDebit: 0 });
    expect(planManualStockDebit({ ...base, accounted: 3, quantity: 5 }).mscDebit).toBe(2);
  });
  it("consumes channel extra first without modifying feed-driven stock", () => {
    expect(planManualStockDebit({ ...base, extraStock: 2 })).toEqual({ accounted: 3, extraDebit: 2, mscDebit: 1 });
    expect(planManualStockDebit({ ...base, extraStock: 2, mscLocked: false })).toEqual({ accounted: 3, extraDebit: 2, mscDebit: 0 });
  });
  it("never credits stock from lower quantities or overdraws", () => {
    expect(planManualStockDebit({ ...base, quantity: 2, accounted: 3 })).toEqual({ accounted: 3, mscDebit: 0, extraDebit: 0 });
    expect(planManualStockDebit({ ...base, mscStock: 1 }).mscDebit).toBe(1);
  });
  it("excludes historical, missing and invalid dates", () => {
    for (const date of [new Date("2026-09-28"), null, new Date("invalid")]) {
      expect(planManualStockDebit({ ...base, orderDate: date, extraStock: 10 })).toEqual({ accounted: 3, mscDebit: 0, extraDebit: 0 });
    }
  });
  it("does not consume newly reset stock for an older order", () => {
    const later = new Date("2026-09-29T11:00:00Z");
    expect(planManualStockDebit({ ...base, mscEpoch: later, extraEpoch: later, extraStock: 20 }).mscDebit).toBe(0);
    expect(planManualStockDebit({ ...base, mscEpoch: later, extraEpoch: later, extraStock: 20 }).extraDebit).toBe(0);
  });
  it("uses on-hold reservations but not Woo pending payment or dead orders", () => {
    expect(shouldDebitOrderStock("woocommerce", "pending", "on-hold")).toBe(true);
    expect(shouldDebitOrderStock("woocommerce", "pending", "pending")).toBe(false);
    expect(shouldDebitOrderStock("trendyol", "pending", "Created")).toBe(true);
    for (const status of ["cancelled", "returned", "refunded"]) expect(shouldDebitOrderStock("woocommerce", status, status)).toBe(false);
  });
});

it("does not reallocate an old sale to base stock after channel extra was recounted", () => {
  expect(planManualStockDebit({ ...base, extraStock: 10, extraEpoch: new Date("2026-09-29T11:00:00Z") })).toEqual({ accounted: 3, mscDebit: 0, extraDebit: 0 });
});
