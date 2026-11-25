import { combineValues } from "./feeds-transforms";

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

/** Eksik/bozuk sayılar sıfır değildir. Adet/para için eşleme motorunun ayrıştırıcısı kullanılır. */
function ruleNumber(value: string): number | null {
  const cleaned = (value ?? "").trim().replace(/^(?:TRY|TRL|TL|USD|EUR|GBP|[₺$€£])\s*/i, "").replace(/\s*(?:TRY|TRL|TL|USD|EUR|GBP|[₺$€£])$/i, "").trim()
    // Tedarikçi stok ifadeleri: "+500", "500+", ">500", "> 500" → 500 (en az 500 var demek).
    .replace(/^(?:\+|>=?|≥)\s*/, "").replace(/\s*\+$/, "");
  if (!/^-?\d+(?:[.,]\d+)*$/.test(cleaned)) return null;
  const result = Number(combineValues([cleaned], "sum", "", true));
  return Number.isFinite(result) ? result : null;
}

const isNumericOperator = (op: OperatorKey) => ["gt", "lt", "gte", "lte"].includes(op);
function compareNumbers(left: number | null, op: OperatorKey, right: number | null): boolean {
  if (left === null || right === null) return false;
  switch (op) {
    case "gt": return left > right;
    case "lt": return left < right;
    case "gte": return left >= right;
    case "lte": return left <= right;
    default: return false;
  }
}

export function evaluateOperator(left: string, op: OperatorKey, right: string): boolean {
  const l = left ?? "";
  const r = right ?? "";
  if (isNumericOperator(op)) return compareNumbers(ruleNumber(l), op, ruleNumber(r));
  switch (op) {
    case "eq": return l === r;
    case "neq": return l !== r;
    case "contains": return l.includes(r);
    case "not_contains": return !l.includes(r);
    case "starts_with": return l.startsWith(r);
    case "ends_with": return l.endsWith(r);
    case "empty": return l.trim() === "";
    case "not_empty": return l.trim() !== "";
    case "in_list": return r.split(",").map((s) => s.trim()).includes(l.trim());
    case "not_in_list": return !r.split(",").map((s) => s.trim()).includes(l.trim());
    default: return false;
  }
}

export interface RuleCondition { sourcePath: string; operator: OperatorKey; compareValue: string | null }

export interface RuleConditionEvaluation {
  sourcePath: string;
  operator: OperatorKey;
  compareValue: string;
  components: { path: string; value: string; numericValue: number | null }[];
  value: string;
  matched: boolean;
  error?: string;
}

/** Yalnız + ile en fazla 32 XML yolu toplanabilir. Tam anahtar varsa önceliklidir; eval kullanılmaz. */
export function evaluateRuleCondition(condition: RuleCondition, getValue: (path: string) => string): RuleConditionEvaluation {
  const { sourcePath, operator } = condition;
  const compareValue = condition.compareValue ?? "";
  const exact = getValue(sourcePath) ?? "";
  const isSum = exact === "" && sourcePath.includes("+");
  const paths = isSum ? sourcePath.slice(0, 2049).split("+").map((p) => p.trim()) : [sourcePath];
  if (isSum && (sourcePath.length > 2048 || paths.length > 32 || paths.some((p) => !p || /[\s()*]/.test(p)))) {
    return { sourcePath, operator, compareValue, components: [], value: "", matched: false,
      error: "Geçersiz toplam ifadesi: + ile ayrılmış en fazla 32 XML yolu kullanın." };
  }
  const components = paths.map((path) => {
    const value = getValue(path) ?? "";
    return { path, value, numericValue: ruleNumber(value) };
  });
  let error: string | undefined;
  if (isSum || isNumericOperator(operator)) {
    const invalid = components.filter((c) => c.numericValue === null);
    if (invalid.length) error = `Eksik veya sayısal olmayan alan: ${invalid.map((c) => c.path).join(", ")}`;
  }
  // Ham değerler eşlemedeki sum ayrıştırıcısından geçer. Sonuç tekrar binlik-ayraç sezgisine sokulmaz.
  const value = isSum && !error ? combineValues(components.map((c) => c.value), "sum", "", true) : exact;
  const numericValue = isSum ? Number(value) : components[0]?.numericValue ?? null;
  if (!error && isSum && !Number.isFinite(numericValue)) error = "Toplam sonlu bir sayı değil.";
  if (!error && isNumericOperator(operator) && ruleNumber(compareValue) === null) error = "Karşılaştırma değeri geçerli bir sayı değil.";
  const matched = !error && (isNumericOperator(operator)
    ? compareNumbers(numericValue, operator, ruleNumber(compareValue))
    : evaluateOperator(value, operator, compareValue));
  return { sourcePath, operator, compareValue, components, value, matched, ...(error ? { error } : {}) };
}

/** Koşulları AND/OR mantığıyla değerlendirir. Koşul yoksa eşleşir (true). */
export function ruleMatches(conditions: RuleCondition[], logic: ConditionLogic, getValue: (path: string) => string): boolean {
  if (conditions.length === 0) return true;
  const results = conditions.map((c) => evaluateRuleCondition(c, getValue).matched);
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
