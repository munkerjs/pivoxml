// Zamanlı otomatik devralma — SAF zamanlama kuralı (istemci de import eder; ağ/DB yok).

export const AUTO_EVERY_HOURS = [24, 12, 6, 3] as const;
export const AUTO_MAX_PER_RUN_DEFAULT = 300;
export const AUTO_MAX_PER_RUN_LIMIT = 2000;

export interface AutoScheduleInput { enabled?: boolean; everyHours?: number; hour?: number; lastRunAt?: string }

export function normalizeEveryHours(v: unknown): number {
  const n = Number(v);
  return (AUTO_EVERY_HOURS as readonly number[]).includes(n) ? n : 24;
}
export function normalizeHour(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 23 ? n : 3;
}
export function normalizeMaxPerRun(v: unknown): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 1) return AUTO_MAX_PER_RUN_DEFAULT;
  return Math.min(n, AUTO_MAX_PER_RUN_LIMIT);
}

/**
 * Zamanı geldi mi? `now`/`istDate`/`istHour` = şu anki İstanbul tarihi (YYYY-AA-GG) ve saati.
 * - Günde bir (24): seçilen saat geçtiyse ve bugün (İstanbul) henüz çalışmadıysa.
 * - N saatte bir: son çalışmadan bu yana N saat geçtiyse (hiç çalışmadıysa hemen).
 */
export function isAutoAdoptDue(s: AutoScheduleInput, now: Date, istDate: string, istHour: number, lastIstDate: string | null): boolean {
  if (!s.enabled) return false;
  const every = normalizeEveryHours(s.everyHours);
  const last = s.lastRunAt ? Date.parse(s.lastRunAt) : NaN;
  if (every === 24) {
    if (istHour < normalizeHour(s.hour)) return false;
    return lastIstDate !== istDate;
  }
  if (!Number.isFinite(last)) return true;
  return now.getTime() - last >= every * 3600_000 - 60_000; // 1 dk tolerans (worker 10 dk'da bir bakar)
}
