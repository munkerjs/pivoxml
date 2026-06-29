import type { PackageRow } from "./packages";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** İndirim geçerlilik penceresi içinde miyiz? Pencere yoksa (her iki tarih de boş) indirim yok. */
export function isDiscountActive(
  pkg: Pick<PackageRow, "discountStartsAt" | "discountEndsAt">,
  now: Date = new Date(),
): boolean {
  const s = pkg.discountStartsAt;
  const e = pkg.discountEndsAt;
  if (!s && !e) return false;
  if (s && now < s) return false;
  if (e && now > e) return false;
  return true;
}

export interface CyclePricing {
  cycle: "monthly" | "yearly";
  baseTotalUsd: number;       // döngü başına taban tutar (aylık=1 ay, yıllık=12 ay)
  effectiveTotalUsd: number;  // indirim uygulanmış döngü tutarı (faturalanan)
  basePerMonthUsd: number;    // aylık baza indirgenmiş taban
  effectivePerMonthUsd: number; // aylık baza indirgenmiş indirimli
  discountPct: number;
  discountActive: boolean;
}

/** Bir döngü için fiyatlandırma; yıllık tutar 12'ye bölünüp aylık baza indirgenir. */
export function priceForCycle(pkg: PackageRow, cycle: "monthly" | "yearly", now: Date = new Date()): CyclePricing {
  const baseTotal = Number(cycle === "yearly" ? pkg.priceYearlyUsd : pkg.priceMonthlyUsd);
  const basePerMonth = cycle === "yearly" ? baseTotal / 12 : baseTotal;
  const pctRaw = cycle === "yearly" ? pkg.discountYearlyPct : pkg.discountMonthlyPct;
  const active = isDiscountActive(pkg, now) && pctRaw != null && Number(pctRaw) > 0;
  const pct = active ? Number(pctRaw) : 0;
  const factor = 1 - pct / 100;
  return {
    cycle,
    baseTotalUsd: round2(baseTotal),
    effectiveTotalUsd: round2(baseTotal * factor),
    basePerMonthUsd: round2(basePerMonth),
    effectivePerMonthUsd: round2(basePerMonth * factor),
    discountPct: pct,
    discountActive: active,
  };
}
