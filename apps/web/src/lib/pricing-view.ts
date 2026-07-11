import { priceForCycle, convertUsdToTry, MODULES, MODULE_GROUPS, type PackageRow, type CustomPricingConfig } from "@velocity/db";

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

/** Builder'ın (client) kullanacağı etiketli modül görünümü — db paketi client'a sızmasın diye sunucuda hazırlanır. */
export interface CustomModuleView { key: string; label: string; group: string; mode: "core" | "optional"; priceTry: number; defaultOn: boolean }
export function buildCustomModuleView(cfg: CustomPricingConfig): CustomModuleView[] {
  const groupLabel = new Map(MODULE_GROUPS.map((g) => [g.key as string, g.label]));
  return (cfg.modules ?? [])
    .filter((m) => m.mode !== "off")
    .map((m) => {
      const def = MODULES.find((x) => x.key === m.key);
      return {
        key: m.key as string,
        label: def?.label ?? m.key,
        group: groupLabel.get((def?.group as string) ?? "") ?? "Diğer",
        mode: m.mode as "core" | "optional",
        priceTry: Number(m.priceTry) || 0,
        defaultOn: !!m.defaultOn,
      };
    });
}
