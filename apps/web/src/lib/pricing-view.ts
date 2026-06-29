import { priceForCycle, convertUsdToTry, MODULES, type PackageRow } from "@velocity/db";

export interface PricedCycle {
  perMonthUsd: number;
  perMonthTry: number | null;
  basePerMonthUsd: number;
  discountActive: boolean;
  discountPct: number;
  totalUsd: number;
  totalTry: number | null;
}

export interface PricedPackage {
  id: string;
  name: string;
  description: string | null;
  features: string[];
  monthly: PricedCycle;
  yearly: PricedCycle;
}

function cycleView(pkg: PackageRow, cycle: "monthly" | "yearly", rate: number): PricedCycle {
  const p = priceForCycle(pkg, cycle);
  return {
    perMonthUsd: p.effectivePerMonthUsd,
    perMonthTry: rate ? convertUsdToTry(p.effectivePerMonthUsd, rate) : null,
    basePerMonthUsd: p.basePerMonthUsd,
    discountActive: p.discountActive,
    discountPct: p.discountPct,
    totalUsd: p.effectiveTotalUsd,
    totalTry: rate ? convertUsdToTry(p.effectiveTotalUsd, rate) : null,
  };
}

export function buildPricedPackages(packages: PackageRow[], rate: number): PricedPackage[] {
  return packages.map((pkg) => ({
    id: pkg.id,
    name: pkg.name,
    description: pkg.description,
    features: pkg.modules.map((m) => MODULES.find((x) => x.key === m)?.label ?? m),
    monthly: cycleView(pkg, "monthly", rate),
    yearly: cycleView(pkg, "yearly", rate),
  }));
}
