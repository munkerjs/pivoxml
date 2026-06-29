import { expect, test } from "vitest";
import { priceForCycle, isDiscountActive } from "../src/pricing";
import type { PackageRow } from "../src/packages";

function pkg(over: Partial<PackageRow>): PackageRow {
  return {
    id: "p", name: "P", slug: "p", description: null, isActive: true, sortOrder: 0,
    priceMonthlyUsd: "100.00", priceYearlyUsd: "1200.00", modules: [], limits: {},
    discountMonthlyPct: null, discountYearlyPct: null, discountStartsAt: null, discountEndsAt: null,
    createdAt: new Date(), updatedAt: new Date(), ...over,
  };
}

test("no discount: yearly shows per-month base", () => {
  const m = priceForCycle(pkg({}), "monthly");
  expect(m.effectivePerMonthUsd).toBe(100);
  const y = priceForCycle(pkg({}), "yearly");
  expect(y.basePerMonthUsd).toBe(100); // 1200 / 12
  expect(y.effectiveTotalUsd).toBe(1200);
});

test("active discount applies to the right cycle only", () => {
  const now = new Date("2026-06-29");
  const p = pkg({
    discountMonthlyPct: "20.00", discountYearlyPct: "10.00",
    discountStartsAt: new Date("2026-06-01"), discountEndsAt: new Date("2026-07-01"),
  });
  const m = priceForCycle(p, "monthly", now);
  expect(m.discountActive).toBe(true);
  expect(m.effectivePerMonthUsd).toBe(80);
  const y = priceForCycle(p, "yearly", now);
  expect(y.effectiveTotalUsd).toBe(1080); // 1200 * 0.9
  expect(y.effectivePerMonthUsd).toBe(90);
});

test("discount outside window is inactive", () => {
  const p = pkg({
    discountMonthlyPct: "20.00",
    discountStartsAt: new Date("2026-06-01"), discountEndsAt: new Date("2026-06-10"),
  });
  expect(isDiscountActive(p, new Date("2026-06-29"))).toBe(false);
  expect(priceForCycle(p, "monthly", new Date("2026-06-29")).effectivePerMonthUsd).toBe(100);
});
