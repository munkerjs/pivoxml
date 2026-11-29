// Search Console — SAF yardımcılar (istemci de import edebilir; ağ/DB yok). PivoSEO lib/gsc.ts'den sadeleştirildi.
export const GSC_FINAL_LAG_DAYS = 3;     // Google'ın "kesin" verisi ~3 gün geriden gelir
export const GSC_HISTORY_DAYS = 90;      // ilk eşitlemede geriye dönük gün
export const GSC_KEEP_DAYS = 180;        // ham veri saklama süresi
export const GSC_WINDOW_DAYS = 7;        // istek penceresi
export const GSC_PAGE_SIZE = 25_000;     // API üst sınırı
export const GSC_WINDOW_ROW_CAP = 100_000;
const DAY = 86_400_000;

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => isoDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY));
export const latestFinalDate = (now = Date.now()) => isoDay(new Date(now - GSC_FINAL_LAG_DAYS * DAY));

/** "https://www.Ornek.com/x" → "ornek.com" (www atılır). */
export function hostOf(url: string): string {
  try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

/** Mülk sitenin alan adını kapsıyor mu: "sc-domain:ornek.com" alt alan adlarını da kapsar; URL önekli mülk aynı host olmalı. */
export function propertyCovers(property: string, storeUrl: string): boolean {
  const host = hostOf(storeUrl);
  if (!host) return false;
  if (property.startsWith("sc-domain:")) { const d = property.slice(10).toLowerCase(); return host === d || host.endsWith(`.${d}`); }
  return hostOf(property) === host;
}

/** Siteye en uygun mülk: önce alan adı mülkü (tüm www/http varyantları), sonra aynı hostlu URL öneki. */
export function suggestProperty(storeUrl: string, properties: string[]): string | null {
  const ok = properties.filter((p) => propertyCovers(p, storeUrl));
  return ok.find((p) => p.startsWith("sc-domain:")) ?? ok[0] ?? null;
}

/** Alan adı mülkünde yalnız bu sitenin sayfaları (alt alan adları başka site olabilir): sayfa regex süzgeci. */
export function pageRegexFor(property: string, storeUrl: string): string | null {
  if (!property.startsWith("sc-domain:")) return null;
  const host = hostOf(storeUrl).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return host ? `^https?://(www\\.)?${host}(/|$)` : null;
}

export interface SyncWindow { start: string; end: string }
/** Eşitlenecek pencereler (eskiden yeniye). İlk eşitleme `GSC_HISTORY_DAYS` gün geriden başlar; en çok `max` pencere. */
export function syncWindows(syncedThrough: string | null, finalDate: string, max: number): SyncWindow[] {
  let start = syncedThrough ? addDays(syncedThrough, 1) : addDays(finalDate, -(GSC_HISTORY_DAYS - 1));
  const floor = addDays(finalDate, -(GSC_KEEP_DAYS - 1));
  if (start < floor) start = floor;
  const out: SyncWindow[] = [];
  while (start <= finalDate && out.length < max) {
    const end = addDays(start, GSC_WINDOW_DAYS - 1) > finalDate ? finalDate : addDays(start, GSC_WINDOW_DAYS - 1);
    out.push({ start, end });
    start = addDays(end, 1);
  }
  return out;
}

/** Search Console ülke kodları (alpha-3, küçük harf). Boş/geçersiz → 'tur'. */
export function normalizeCountry(v: string | null | undefined): string {
  const s = (v ?? "").trim().toLowerCase();
  return s === "all" || /^[a-z]{3}$/.test(s) ? s : "tur";
}
