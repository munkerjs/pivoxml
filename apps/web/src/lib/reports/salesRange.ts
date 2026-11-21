// Satış Analizleri — saf yardımcılar (istemci de import eder). Tarihler İstanbul günüdür (UTC+3, yaz saati yok).

export interface DayRange { from: string; to: string }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TR_OFFSET_MS = 3 * 3600_000;

/** İstanbul'a göre bugünün tarihi (YYYY-MM-DD). */
export function istanbulToday(now: Date = new Date()): string {
  return new Date(now.getTime() + TR_OFFSET_MS).toISOString().slice(0, 10);
}

/** YYYY-MM-DD'ye gün ekler/çıkarır. */
export function addDays(day: string, n: number): string {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** İki gün arasındaki gün sayısı (ikisi de dahil). */
export function daysBetween(r: DayRange): number {
  return Math.round((Date.parse(r.to + "T00:00:00Z") - Date.parse(r.from + "T00:00:00Z")) / 86_400_000) + 1;
}

/** Son N gün (bugün dahil). Varsayılan 30. */
export function lastNDays(n = 30, now: Date = new Date()): DayRange {
  const to = istanbulToday(now);
  return { from: addDays(to, -(Math.max(1, n) - 1)), to };
}

/** Bu ay (ayın 1'i → bugün). */
export function thisMonth(now: Date = new Date()): DayRange {
  const to = istanbulToday(now);
  return { from: to.slice(0, 8) + "01", to };
}

/** Geçersiz/eksik/ters aralığı düzeltir; en çok 3 yıl (1096 gün). Bozuksa son 30 gün. */
export function normalizeRange(from: string | undefined | null, to: string | undefined | null, now: Date = new Date()): DayRange {
  if (!from || !to || !DAY_RE.test(from) || !DAY_RE.test(to) || isNaN(Date.parse(from)) || isNaN(Date.parse(to))) return lastNDays(30, now);
  let r: DayRange = from <= to ? { from, to } : { from: to, to: from };
  if (daysBetween(r) > 1096) r = { from: addDays(r.to, -1095), to: r.to };
  return r;
}

/** Aynı uzunluktaki önceki dönem (karşılaştırma için). */
export function previousRange(r: DayRange): DayRange {
  const n = daysBetween(r);
  return { from: addDays(r.from, -n), to: addDays(r.from, -1) };
}

/** İstanbul günü aralığını sorgu sınırlarına çevirir (from 00:00 → to 23:59:59.999, +03:00). */
export function rangeBounds(r: DayRange): { from: Date; to: Date } {
  return { from: new Date(r.from + "T00:00:00.000+03:00"), to: new Date(r.to + "T23:59:59.999+03:00") };
}

/** Günlük seriyi aralığın TÜM günleriyle doldurur (satış olmayan gün = 0) — grafikte boşluk kalmasın. */
export function fillDaily<T extends { day: string }>(points: T[], r: DayRange, empty: (day: string) => T): T[] {
  const byDay = new Map(points.map((p) => [p.day, p]));
  const out: T[] = [];
  const n = Math.min(daysBetween(r), 1096);
  for (let i = 0; i < n; i++) {
    const d = addDays(r.from, i);
    out.push(byDay.get(d) ?? empty(d));
  }
  return out;
}

/** Uzun aralıkta günlük seriyi haftalık/aylık kovalara toplar (grafik okunur kalsın). */
export function bucketSeries<T extends { day: string }>(points: T[], sum: (a: T, b: T) => T): { bucket: "day" | "week" | "month"; points: T[] } {
  const bucket: "day" | "week" | "month" = points.length > 400 ? "month" : points.length > 92 ? "week" : "day";
  if (bucket === "day") return { bucket, points };
  const keyOf = (day: string) => {
    if (bucket === "month") return day.slice(0, 7) + "-01";
    const d = new Date(day + "T00:00:00Z");
    const dow = (d.getUTCDay() + 6) % 7; // pazartesi = 0
    return addDays(day, -dow);
  };
  const map = new Map<string, T>();
  for (const p of points) {
    const k = keyOf(p.day);
    const cur = map.get(k);
    map.set(k, cur ? sum(cur, p) : { ...p, day: k });
  }
  return { bucket, points: [...map.values()].sort((a, b) => a.day.localeCompare(b.day)) };
}

/** Marj yüzdesi (kâr / kârı bilinen ciro). Ciro yoksa null. */
export function marginPct(profit: number | null | undefined, revenue: number): number | null {
  if (profit == null || !(revenue > 0)) return null;
  return Math.round((profit / revenue) * 1000) / 10;
}

/** Önceki döneme göre değişim yüzdesi. Önceki 0 ise null (sonsuz artış gösterilmez). */
export function changePct(cur: number, prev: number): number | null {
  if (!(prev > 0)) return null;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}
