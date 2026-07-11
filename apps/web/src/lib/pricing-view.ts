import { priceForCycle, convertUsdToTry, MODULES, MODULE_GROUPS, LIMITS, type PackageRow, type CustomPricingConfig } from "@velocity/db";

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

// ————— Detaylı karşılaştırma matrisi (fiyatlandırma sayfası) —————
export interface MatrixModuleRow { key: string; label: string; per: boolean[] }
export interface MatrixModuleGroup { group: string; rows: MatrixModuleRow[] }
export interface MatrixLimitRow { key: string; label: string; per: (number | null)[] }
export interface PackageMatrix { packageNames: string[]; moduleGroups: MatrixModuleGroup[]; limits: MatrixLimitRow[] }

/** Tüm modüller (grup grup) + tüm limitler, paket başına değerle. Sunucuda kurulur. */
export function buildPackageMatrix(packages: PackageRow[]): PackageMatrix {
  const groups: MatrixModuleGroup[] = MODULE_GROUPS.map((g) => ({
    group: g.label,
    rows: MODULES.filter((m) => m.group === g.key).map((m) => ({
      key: m.key as string,
      label: m.label,
      per: packages.map((p) => p.modules.includes(m.key)),
    })),
  })).filter((g) => g.rows.length > 0);
  const limits: MatrixLimitRow[] = LIMITS.map((l) => ({
    key: l.key as string,
    label: l.label,
    per: packages.map((p) => {
      const v = (p.limits as Record<string, number | null | undefined>)[l.key];
      return v == null ? null : Number(v);
    }),
  }));
  return { packageNames: packages.map((p) => p.name), moduleGroups: groups, limits };
}
