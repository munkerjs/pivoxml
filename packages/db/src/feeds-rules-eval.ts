export const OPERATORS = [
  { key: "eq", label: "Eşittir" },
  { key: "neq", label: "Eşit Değil" },
  { key: "contains", label: "İçerir" },
  { key: "not_contains", label: "İçermez" },
  { key: "starts_with", label: "İle Başlar" },
  { key: "ends_with", label: "İle Biter" },
  { key: "gt", label: "Büyüktür" },
  { key: "lt", label: "Küçüktür" },
  { key: "gte", label: "Büyük Eşit" },
  { key: "lte", label: "Küçük Eşit" },
  { key: "empty", label: "Boş" },
  { key: "not_empty", label: "Dolu" },
  { key: "in_list", label: "Listede Var (virgüllü)" },
  { key: "not_in_list", label: "Listede Yok (virgüllü)" },
] as const;
export type OperatorKey = (typeof OPERATORS)[number]["key"];

export const ACTION_TYPES = [
  { key: "skip", label: "Ürünü Atla" },
  { key: "set_value", label: "Sabit Değer Ata" },
  { key: "add_subtract", label: "Değer Ekle / Çıkart (+/-)" },
  { key: "multiply", label: "Çarpanla Arttır / Azalt" },
  { key: "apply_discount", label: "İndirim Uygula (%)" },
] as const;
export type ActionType = (typeof ACTION_TYPES)[number]["key"];

export const CONDITION_LOGICS = [
  { key: "and", label: "Ve (Tüm Koşullar Sağlanmalı)" },
  { key: "or", label: "Veya (En az Bir Koşul Sağlanmalı)" },
] as const;
export type ConditionLogic = (typeof CONDITION_LOGICS)[number]["key"];

/** Kural karşılaştırmaları için sağlam sayı ayrıştırma: TR/EN ondalık + binlik ayırıcı + para birimi/harf temizliği.
 *  "1.234,56" → 1234.56, "199,90 TL" → 199.9, "1,299.00" → 1299, sayı yoksa 0. */
const num = (v: string) => {
  let s = (v ?? "").trim().replace(/[^0-9.,-]/g, "");
  if (!/[0-9]/.test(s)) return 0;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (lc > -1) s = s.replace(",", ".");
  const parts = s.split(".");
  if (parts.length > 2) s = parts.slice(0, -1).join("") + "." + parts[parts.length - 1];
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
};

export function evaluateOperator(left: string, op: OperatorKey, right: string): boolean {
  const l = left ?? "";
  const r = right ?? "";
  switch (op) {
    case "eq": return l === r;
    case "neq": return l !== r;
    case "contains": return l.includes(r);
    case "not_contains": return !l.includes(r);
    case "starts_with": return l.startsWith(r);
    case "ends_with": return l.endsWith(r);
    case "gt": return num(l) > num(r);
    case "lt": return num(l) < num(r);
    case "gte": return num(l) >= num(r);
    case "lte": return num(l) <= num(r);
    case "empty": return l.trim() === "";
    case "not_empty": return l.trim() !== "";
    case "in_list": return r.split(",").map((s) => s.trim()).includes(l.trim());
    case "not_in_list": return !r.split(",").map((s) => s.trim()).includes(l.trim());
    default: return false;
  }
}

export interface RuleCondition { sourcePath: string; operator: OperatorKey; compareValue: string }

/** Koşulları AND/OR mantığıyla değerlendirir. Koşul yoksa eşleşir (true). */
export function ruleMatches(conditions: RuleCondition[], logic: ConditionLogic, getValue: (path: string) => string): boolean {
  if (conditions.length === 0) return true;
  const results = conditions.map((c) => evaluateOperator(getValue(c.sourcePath), c.operator, c.compareValue ?? ""));
  return logic === "or" ? results.some(Boolean) : results.every(Boolean);
}

export interface RuleActionConfig { field?: string; value?: string }

/** Aksiyonu ürüne uygular; skip=true ise ürün atlanmalı. */
export function applyRuleAction(product: Record<string, string>, actionType: ActionType, config: RuleActionConfig): { skip: boolean; product: Record<string, string> } {
  const p = { ...product };
  const field = config.field ?? "";
  switch (actionType) {
    case "skip": return { skip: true, product: p };
    case "set_value": if (field) p[field] = config.value ?? ""; break;
    case "add_subtract": if (field) p[field] = String(num(p[field]) + num(config.value ?? "0")); break;
    case "multiply": if (field) p[field] = String(num(p[field]) * num(config.value ?? "1")); break;
    case "apply_discount": if (field) p[field] = String(Math.round(num(p[field]) * (1 - num(config.value ?? "0") / 100) * 100) / 100); break;
    default: break;
  }
  return { skip: false, product: p };
}
