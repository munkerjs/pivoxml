import { numStrOrNull } from "../../../../../packages/db/src/feeds-pipeline";
import type { ExcelRule, ExcelRuleLogic, ExcelSourceRow } from "./types";
export function evaluateExcelRules(
  row: ExcelSourceRow,
  rules: ExcelRule[],
  logic: ExcelRuleLogic,
  safetyStock: number
): { included: boolean; reasons: string[] } {
  if (!Number.isFinite(safetyStock) || safetyStock < 0)
    throw new Error("Güvenlik stoğu geçersiz.");
  const matches = (rule: ExcelRule) => {
    const value =
      rule.field === "availableStock"
        ? row.stock === null
          ? null
          : Math.max(0, row.stock - safetyStock)
        : row[rule.field];
    if (value === null || value === undefined) return false;
    if (typeof value === "number") {
      const n = numStrOrNull(rule.value, { money: true });
      if (n === null) return false;
      const threshold = Number(n);
      switch (rule.operator) {
        case "eq":
          return value === threshold;
        case "gt":
          return value > threshold;
        case "gte":
          return value >= threshold;
        case "lt":
          return value < threshold;
        case "lte":
          return value <= threshold;
        default:
          return false;
      }
    }
    const actual = value.toLocaleLowerCase("tr-TR"),
      expected = rule.value.toLocaleLowerCase("tr-TR");
    switch (rule.operator) {
      case "contains":
        return actual.includes(expected);
      case "not_contains":
        return !actual.includes(expected);
      case "eq":
        return actual === expected;
      default:
        return false;
    }
  };
  const reasons: string[] = [];
  const excluded = rules.filter(r => r.effect === "exclude" && matches(r));
  if (excluded.length)
    reasons.push(
      ...excluded.map(
        r => `Hariç tutma kuralı: ${r.field} ${r.operator} ${r.value}`
      )
    );
  const includes = rules.filter(r => r.effect === "include");
  const accepted =
    !includes.length ||
    (logic === "any" ? includes.some(matches) : includes.every(matches));
  if (!accepted) reasons.push("Dahil etme kuralları karşılanmadı.");
  return { included: !excluded.length && accepted, reasons };
}
