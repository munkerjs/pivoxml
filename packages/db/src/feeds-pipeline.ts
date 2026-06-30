import { createHash } from "node:crypto";
import { applyMultiValue, applyTransforms, combineValues, type MultiValueStrategy, type TransformKey, type CombineMode } from "./feeds-transforms";
import { ruleMatches, applyRuleAction } from "./feeds-rules-eval";
import type { MappingRow } from "./feeds-mappings";
import type { RuleWithConditions } from "./feeds-rules";

export interface PField { path: string; value: string }

/** Bir kaynak yolu için değerleri toplar (tam eşleşme; yoksa dizi/iç-içe alt yolları). */
export function getValues(fields: PField[], sourcePath: string): string[] {
  if (!sourcePath) return [];
  const exact = fields.filter((f) => f.path === sourcePath).map((f) => f.value);
  if (exact.length) return exact;
  return fields.filter((f) => f.path.startsWith(`${sourcePath}[`) || f.path.startsWith(`${sourcePath}.`)).map((f) => f.value);
}

/** Alan eşlemelerini uygular. Zorunlu bir alan boşsa null döner (ürün atlanır). */
export function mapProduct(fields: PField[], mappings: MappingRow[]): { product: Record<string, string>; images: string[] } | null {
  const product: Record<string, string> = {};
  let images: string[] = [];
  for (const m of mappings) {
    const paths = m.sourcePaths && m.sourcePaths.length ? m.sourcePaths : (m.sourcePath ? [m.sourcePath] : []);
    if (m.targetField === "images") {
      const all = paths.flatMap((p) => getValues(fields, p));
      images = all.length ? all : (m.defaultValue ? [m.defaultValue] : []);
      continue;
    }
    // Her yol kendi içinde (tekrar eden düğümler) multiValueStrategy ile tek değere indirilir;
    // birden çok yol varsa combineMode ile birleştirilir (ör. depo stoklarını topla).
    const perPath = paths.map((p) => {
      const vals = getValues(fields, p);
      return vals.length ? applyMultiValue(vals, m.multiValueStrategy as MultiValueStrategy) : "";
    });
    let v = perPath.length <= 1
      ? (perPath[0] ?? "")
      : combineValues(perPath, (m.combineMode ?? "join") as CombineMode, m.combineSeparator ?? "");
    v = applyTransforms(v, (m.transforms ?? []) as TransformKey[]);
    if (v === "" && m.defaultValue != null) v = m.defaultValue;
    if (m.required && v === "") return null;
    product[m.targetField] = v;
  }
  return { product, images };
}

/** Filtre kurallarını öncelik sırasıyla uygular (koşullar ham XML alanlarına bakar; aksiyonlar eşlenmiş alanları değiştirir). */
export function applyRules(fields: PField[], mapped: Record<string, string>, rules: RuleWithConditions[]): { product: Record<string, string>; skipped: boolean } {
  let product = { ...mapped };
  const getVal = (path: string) => fields.find((f) => f.path === path)?.value ?? "";
  for (const r of rules) {
    if (!r.isActive) continue;
    if (!ruleMatches(r.conditions, r.conditionLogic, getVal)) continue;
    const res = applyRuleAction(product, r.actionType, r.actionConfig);
    if (res.skip) return { product, skipped: true };
    product = res.product;
  }
  return { product, skipped: false };
}

/** Para birimi fallback + dövizli ürünlerde TRY karşılığını (rate ile) yazar. */
export function applyFinance(product: Record<string, string>, fallbackCurrency: string, rate: number): Record<string, string> {
  const p = { ...product };
  const cur = p.currency && p.currency.trim() ? p.currency.trim().toUpperCase() : fallbackCurrency;
  p.currency = cur;
  const price = parseFloat((p.price ?? "").replace(",", ".")) || 0;
  p.priceConverted = cur === "TRY" ? String(price) : (rate ? String(Math.round(price * rate * 100) / 100) : "");
  return p;
}

/** Ürün alanlarından kararlı sha256 hash (değişiklik tespiti için). */
export function dataHash(product: Record<string, unknown>, images: string[]): string {
  const obj: Record<string, unknown> = { ...product, __images: images };
  const stable = Object.keys(obj).sort().map((k) => `${k}=${JSON.stringify(obj[k])}`).join("|");
  return createHash("sha256").update(stable).digest("hex");
}
