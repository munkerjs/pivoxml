import type { ExcelRule } from "./types";
export function validateExcelSettings(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Profil ayarları geçersiz.");
  const v = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (v.checkoutGuard !== undefined && typeof v.checkoutGuard !== "boolean")
    throw new Error("Ödeme kontrolü: geçersiz seçim.");
  out.checkoutGuard = v.checkoutGuard !== false;
  for (const key of ["vatIncluded", "fullSnapshot"]) {
    if (typeof v[key] !== "boolean") throw new Error(`${key}: seçim gerekli.`);
    out[key] = v[key];
  }
  for (const [key, min, max, fallback] of [
    ["fxRate", 0.000001, 1000000, 1],
    ["marginValue", 0, 10000000, 0],
    ["extraProfit", 0, 10000000, 0],
    ["extraShipping", 0, 10000000, 0],
    ["discount1", 0, 100, 0],
    ["discount2", 0, 100, 0],
    ["discount3", 0, 100, 0],
    ["discount4", 0, 100, 0],
    ["discount5", 0, 100, 0],
    ["safetyStock", 0, 10000000, 5],
    ["salesQuota", 1, 10000000, 10],
    ["validHours", 1, 720, 24],
  ] as const) {
    const n = v[key] ?? fallback;
    if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max)
      throw new Error(`${key}: geçersiz sayı.`);
    if (
      ["safetyStock", "salesQuota", "validHours"].includes(key) &&
      !Number.isInteger(n)
    )
      throw new Error(`${key}: tam sayı gerekli.`);
    out[key] = n;
  }
  if (v.defaultVat == null) out.defaultVat = null;
  else if (
    typeof v.defaultVat === "number" &&
    v.defaultVat >= 0 &&
    v.defaultVat <= 100
  )
    out.defaultVat = v.defaultVat;
  else throw new Error("KDV oranı geçersiz.");
  for (const [key, allowed] of [
    ["marginType", ["percent", "fixed"]],
    ["priceMode", ["file", "existing"]],
    ["ruleLogic", ["all", "any"]],
  ] as const) {
    if (!allowed.includes(v[key] as never))
      throw new Error(`${key}: geçersiz seçim.`);
    out[key] = v[key];
  }
  for (const key of ["defaultCost", "costOverride"]) {
    const n = v[key];
    if (n == null || n === "" || (key === "defaultCost" && n === 0)) out[key] = null;
    else if (
      typeof n === "number" &&
      Number.isFinite(n) &&
      n > 0 &&
      n < 100000000
    )
      out[key] = n;
    else throw new Error("Alış maliyeti pozitif sayı olmalı.");
  }
  const matchField = v.matchField ?? "sku";
  if (!["sku", "barcode", "matchedSku"].includes(String(matchField)))
    throw new Error("Ürün eşleştirme alanı geçersiz.");
  out.matchField = matchField;
  const currency = String(v.currency ?? "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Para birimi gerekli.");
  out.currency = currency;
  if (currency === "TRY") out.fxRate = 1;
  const rules = v.rules ?? [];
  if (!Array.isArray(rules) || rules.length > 100)
    throw new Error("En fazla 100 koşul kullanın.");
  out.rules = rules.map((rule: ExcelRule) => {
    if (
      ![
        "name",
        "code",
        "barcode",
        "stock",
        "cost",
        "unit",
        "availableStock",
      ].includes(rule.field) ||
      !["contains", "not_contains", "eq", "gt", "gte", "lt", "lte"].includes(
        rule.operator
      ) ||
      !["include", "exclude"].includes(rule.effect) ||
      typeof rule.value !== "string" ||
      rule.value.length > 200
    )
      throw new Error("İçe aktarma koşulu geçersiz.");
    return {
      field: rule.field,
      operator: rule.operator,
      effect: rule.effect,
      value: rule.value,
    };
  });
  const mapping = v.mapping ?? {};
  if (typeof mapping !== "object" || !mapping || Array.isArray(mapping))
    throw new Error("Kolon eşleştirmesi geçersiz.");
  out.mapping = Object.fromEntries(
    Object.entries(mapping)
      .filter(([k]) =>
        [
          "code",
          "name",
          "barcode",
          "stock",
          "cost",
          "vat",
          "unit",
          "minimum",
        ].includes(k)
      )
      .map(([k, val]) => {
        if (typeof val !== "string" || val.length > 200)
          throw new Error("Kolon adı geçersiz.");
        return [k, val];
      })
  );
  const multipliers = v.unitMultipliers ?? {};
  if (
    typeof multipliers !== "object" ||
    !multipliers ||
    Array.isArray(multipliers) ||
    Object.keys(multipliers).length > 50
  )
    throw new Error("Birim dönüşümleri geçersiz.");
  out.unitMultipliers = Object.fromEntries(
    Object.entries(multipliers).map(([k, n]) => {
      if (
        !k ||
        k.length > 20 ||
        typeof n !== "number" ||
        !Number.isInteger(n) ||
        n < 1 ||
        n > 100000
      )
        throw new Error("Birim çarpanı pozitif tam sayı olmalı.");
      return [k.trim().toUpperCase(), n];
    })
  );
  return out;
}
