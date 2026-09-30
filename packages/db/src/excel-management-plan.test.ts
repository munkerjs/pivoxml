import { describe, it, expect } from "vitest";
import {
  planExcelDebit,
  excelSnapshotBaseline,
  excelOrderInWindow,
  validateExcelSelection,
} from "./excel-management-plan";
describe("Excel snapshot accounting", () => {
  const snapshot = new Date("2026-09-30T10:00:00Z");
  it("keeps post-snapshot sales deducted when a file is approved later", () =>
    expect(excelSnapshotBaseline(30, 10)).toBe(20));
  it("counts delayed pre-snapshot sales only toward lifetime quota", () =>
    expect(
      planExcelDebit({
        consumed: 30,
        baselineConsumed: 20,
        quantity: 5,
        accounted: 0,
        orderDate: new Date("2026-09-30T09:00:00Z"),
        snapshotAt: snapshot,
      }),
    ).toEqual({ delta: 5, consumed: 35, baselineConsumed: 25 }));
  it("counts subsequent sales against both quota and source stock once", () => {
    const first = planExcelDebit({
      consumed: 30,
      baselineConsumed: 20,
      quantity: 5,
      accounted: 0,
      orderDate: new Date("2026-09-30T11:00:00Z"),
      snapshotAt: snapshot,
    });
    expect(first).toEqual({ delta: 5, consumed: 35, baselineConsumed: 20 });
    expect(
      planExcelDebit({
        ...first,
        quantity: 5,
        accounted: 5,
        orderDate: snapshot,
        snapshotAt: snapshot,
      }).delta,
    ).toBe(0);
  });
  it("does not extend a closed offer window when other fields change", () => {
    expect(
      excelOrderInWindow(new Date("2026-09-30T12:00:00Z"), {
        startedAt: snapshot,
        endedAt: new Date("2026-09-30T11:00:00Z"),
      }),
    ).toBe(false);
    expect(
      excelOrderInWindow(new Date("2026-09-30T10:30:00Z"), {
        startedAt: snapshot,
        endedAt: new Date("2026-09-30T11:00:00Z"),
      }),
    ).toBe(true);
  });
  it("rejects duplicate product actions and omitted full-snapshot stops", () => {
    expect(() =>
      validateExcelSelection(
        [
          { rowId: "1", mscId: "a", action: "update" },
          { rowId: "2", mscId: "a", action: "stop" },
        ],
        [
          { rowId: "1", selected: true },
          { rowId: "2", selected: true },
        ],
        true,
      ),
    ).toThrow();
    expect(() =>
      validateExcelSelection(
        [{ rowId: "1", mscId: "a", action: "stop" }],
        [],
        true,
      ),
    ).toThrow();
    expect(() =>
      validateExcelSelection(
        [{ rowId: "1", mscId: "a", action: "stop" }],
        [],
        false,
      ),
    ).toThrow("Kurala göre");
  });
});
