// Fiyat kuralları uygulama motoru — saf, client-safe (DB import etmez).
// KDV hariç satış fiyatının üzerine, eşleşen kuralları öncelik sırasıyla kümülatif uygular.

export type PrField = "sku" | "category" | "brand" | "name";
export type PrOperator = "eq" | "contains" | "starts_with" | "in_list" | "not_in_list";

export interface PrCondition { field: PrField; operator: PrOperator; value: string }
export interface PrRule {
  id: string; name: string; channelIds: string[]; // boş = tüm siteler; dolu = yalnız o siteler
  conditionLogic: "and" | "or"; effectType: "percent" | "fixed"; effectValue: string | number;
  priority: number; isActive: boolean; conditions: PrCondition[];
}
export interface PrProduct { sku: string; category: string; brand: string; name: string }
export interface PrApplied { id: string; name: string; effectType: "percent" | "fixed"; effectValue: number; delta: number }
export interface PrResult { baseExVat: number; finalExVat: number; applied: PrApplied[] }

const norm = (s: string) => (s ?? "").trim().toLocaleLowerCase("tr-TR");

// Kuralın sağ tarafı (liste/değer) her kart × site × kural için yeniden normalize ediliyordu (toLocaleLowerCase yavaş; binlerce
// kartta saniyeler — Rakip Fiyat Takibi > Ürün Önerileri). Aynı metin → aynı sonuç: önbellek (sınırlı), davranış birebir aynı.
const RIGHT_MAX = 2000;
const listCache = new Map<string, Set<string>>();
const valueCache = new Map<string, string>();
// Ürün tarafı (kategori/marka/ad/SKU) her kural için yeniden normalize ediliyordu → ayrı, daha büyük önbellek.
const LEFT_MAX = 50000;
const leftCache = new Map<string, string>();
const leftPartsCache = new Map<string, string[]>();
function memo<T>(m: Map<string, T>, k: string, f: () => T, max = RIGHT_MAX): T {
  let v = m.get(k);
  if (v === undefined) { if (m.size >= max) m.clear(); v = f(); m.set(k, v); }
  return v;
}

function opMatch(left: string, op: PrOperator, right: string): boolean {
  const l = memo(leftCache, left ?? "", () => norm(left), LEFT_MAX);
  if (op === "in_list" || op === "not_in_list") {
    const set = memo(listCache, right ?? "", () => new Set((right ?? "").split(",").map(norm).filter(Boolean)));
    // Ürünün kendi değeri de virgüllü ÇOKLU olabilir (feed breadcrumb'ı: "Dosyalama,Klasör,Büro Klasörü").
    // Tüm metni tek parça sanıp tam-eşitlik aramak yerine ürünün HER parçasını listeyle KESİŞTİR; böylece
    // çok-kategorili ürünler "listede var" kuralına doğru eşleşir. Tek-değerli ürün davranışı aynı kalır
    // (virgül yoksa leftParts=[l] → set.includes(l) ile birebir aynı) → geriye uyumlu.
    const leftParts = memo(leftPartsCache, left ?? "", () => (left ?? "").split(",").map(norm).filter(Boolean), LEFT_MAX);
    const has = leftParts.some((lp) => set.has(lp));
    return op === "in_list" ? has : !has;
  }
  const r = memo(valueCache, right ?? "", () => norm(right));
  switch (op) {
    case "eq": return l === r;
    case "contains": return l.includes(r);
    case "starts_with": return l.startsWith(r);
    default: return false;
  }
}

export function ruleMatches(rule: PrRule, p: PrProduct): boolean {
  if (rule.conditions.length === 0) return false; // koşulsuz kural tüm ürünlere uygulanmasın
  const results = rule.conditions.map((c) => opMatch(p[c.field] ?? "", c.operator, c.value));
  return rule.conditionLogic === "or" ? results.some(Boolean) : results.every(Boolean);
}

/**
 * baseExVat (₺, KDV hariç) üzerine eşleşen aktif kuralları uygular.
 * channelId verilirse: yalnız kapsamı tüm-site (channelIds boş) OLAN veya channelIds'i o siteyi İÇEREN kurallar.
 */
export function applyPricingRules(baseExVat: number, product: PrProduct, rules: PrRule[], channelId?: string | null): PrResult {
  const eligible = rules
    .filter((r) => r.isActive)
    .filter((r) => r.channelIds.length === 0 || (channelId != null && r.channelIds.includes(channelId)))
    .sort((a, b) => a.priority - b.priority);

  let current = baseExVat;
  const applied: PrApplied[] = [];
  for (const r of eligible) {
    if (!ruleMatches(r, product)) continue;
    const val = typeof r.effectValue === "number" ? r.effectValue : parseFloat(r.effectValue) || 0;
    const delta = r.effectType === "percent" ? (current * val) / 100 : val;
    current += delta;
    applied.push({ id: r.id, name: r.name, effectType: r.effectType, effectValue: val, delta });
  }
  if (current < 0) current = 0;
  return { baseExVat, finalExVat: current, applied };
}

export const OPERATOR_LABELS: Record<PrOperator, string> = {
  eq: "eşittir", contains: "içerir", starts_with: "ile başlar",
  in_list: "listede var (virgüllü)", not_in_list: "listede yok (virgüllü)",
};
export const FIELD_LABELS: Record<PrField, string> = {
  sku: "Stok Kodu (SKU)", category: "Kategori", brand: "Marka", name: "Ürün Adı",
};
