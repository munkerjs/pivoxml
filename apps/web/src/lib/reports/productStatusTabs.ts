// Raporlar > Ürün Durumları: sekme tanımları (saf). Eski rapor adresleri bu sekmelere yönlenir —
// anahtarlar DEĞİŞMEMELİ (derin bağlantılar: dashboard, ürün detayı "geri" linki).

export const PRODUCT_STATUS_TABS = [
  { key: "new", label: "Yeni Ürünler", oldPath: "/reports/new" },
  { key: "restock", label: "Stoğa Gelenler", oldPath: "/reports/restock" },
  { key: "manual-stock", label: "Tükenen Manuel Stoklar", oldPath: "/reports/manual-stock" },
  { key: "removed", label: "Kaldırılanlar", oldPath: "/reports/removed" },
  { key: "404", label: "404 Monitörü", oldPath: "/reports/404" },
  { key: "unlinked", label: "Bağlantısız Ürünler", oldPath: "/reports/unlinked" },
  { key: "site-only", label: "Havuzda Olmayanlar", oldPath: "/reports/site-only" },
  { key: "loss-making", label: "Zararına Satılanlar", oldPath: "/reports/loss-making" },
  { key: "suspicious", label: "Şüpheli Ürünler", oldPath: "/reports/suspicious" },
] as const;

export type ProductStatusTab = (typeof PRODUCT_STATUS_TABS)[number]["key"];

export const PRODUCT_STATUS_PATH = "/reports/products";

/** ?tab= değerini doğrular; bilinmeyen/boş → ilk sekme. */
export function productStatusTab(v: string | string[] | undefined | null): ProductStatusTab {
  const s = Array.isArray(v) ? v[0] : v;
  return (PRODUCT_STATUS_TABS.find((t) => t.key === s)?.key ?? PRODUCT_STATUS_TABS[0].key) as ProductStatusTab;
}

/** Sekme adresi; ek sorgu parametreleri (ör. şüpheli ürün alt sekmesi) korunur. */
export function productStatusHref(tab: ProductStatusTab, extra?: Record<string, string | undefined>): string {
  const qs = new URLSearchParams({ tab });
  for (const [k, v] of Object.entries(extra ?? {})) if (v != null && v !== "" && k !== "tab") qs.set(k, v);
  return `${PRODUCT_STATUS_PATH}?${qs.toString()}`;
}

/** Eski rapor sayfasının yönlendirme hedefi (eski sayfanın sorgu parametreleri taşınır). */
export function redirectForOldReport(tab: ProductStatusTab, searchParams?: Record<string, string | string[] | undefined>): string {
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(searchParams ?? {})) { const s = Array.isArray(v) ? v[0] : v; if (s) extra[k] = s; }
  return productStatusHref(tab, extra);
}
