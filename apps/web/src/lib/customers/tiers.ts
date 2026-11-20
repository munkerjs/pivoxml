// Kurumsal müşteri tipleri (saf; istemci de import eder). Tanım + atamalar hesap ayarında (tenants.settings.customerTiers),
// sitelere eklenti ≥0.74.0 `PUT /velocity/v1/customers/tiers` ile gider; indirimi SİTE uygular (giriş yapmış, hesap e-postası atanmış).
export interface CustomerTier {
  id: string; name: string; percent: number;
  /** true = tüm ürünler; false = yalnız aşağıdaki kategori / marka / SKU'lar. */
  all: boolean; categories: string[]; brands: string[]; skus: string[];
}
export interface CustomerTiersConfig { tiers: CustomerTier[]; assignments: Record<string, string> }

export const DEFAULT_TIERS: CustomerTier[] = [2, 3, 4, 5, 7].map((p, i) => ({
  id: `t${i + 1}`, name: `Müşteri Tipi ${i + 1}`, percent: p, all: true, categories: [], brands: [], skus: [],
}));

const list = (v: unknown): string[] => {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\n,;]+/) : [];
  return [...new Set(arr.map((x) => String(x ?? "").trim()).filter(Boolean))].slice(0, 2000);
};
export const normEmail = (e: unknown): string => String(e ?? "").trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Girdiyi güvenli biçime getirir (sunucu her kayıtta çağırır). Geçersiz tip/atama atılır. */
export function normalizeTiersConfig(raw: unknown): CustomerTiersConfig {
  const r = (raw ?? {}) as { tiers?: unknown; assignments?: unknown };
  const seen = new Set<string>();
  const tiers: CustomerTier[] = [];
  for (const t of Array.isArray(r.tiers) ? r.tiers.slice(0, 20) : []) {
    const o = (t ?? {}) as Record<string, unknown>;
    const id = String(o.id ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const pct = Math.round(Math.min(90, Math.max(0, Number(o.percent) || 0)) * 100) / 100;
    const categories = list(o.categories), brands = list(o.brands), skus = list(o.skus);
    tiers.push({ id, name: String(o.name ?? "").trim().slice(0, 80) || id, percent: pct,
      all: o.all === true || (!categories.length && !brands.length && !skus.length), categories, brands, skus });
  }
  const assignments: Record<string, string> = {};
  const a = (r.assignments ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(typeof a === "object" && a ? a : {})) {
    const e = normEmail(k), tid = String(v ?? "");
    if (EMAIL.test(e) && seen.has(tid)) assignments[e] = tid;
  }
  return { tiers, assignments };
}

/** Kapsam özeti (liste/rozet için). */
export function tierScopeLabel(t: CustomerTier): string {
  if (t.all) return "Tüm ürünler";
  const parts = [t.categories.length ? `${t.categories.length} kategori` : "", t.brands.length ? `${t.brands.length} marka` : "", t.skus.length ? `${t.skus.length} ürün` : ""].filter(Boolean);
  return parts.join(" · ") || "Tüm ürünler";
}
