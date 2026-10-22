// Kaynaksız dövizli ürünlerin günlük kur güncellemesi (worker-safe: göreli import). Ham fiyat döviz olarak sabit
// kalır; kur TCMB'den tazelenir → TL satış fiyatı kurla yürür, değişen kartların yayınları senkron sırasına girer.
import { getTcmbRates, refreshManualFxRates, markPublicationsPendingSync } from "@velocity/db";

const LAST_KEY = "fx-manual:last-run";
/** TCMB gösterge kurları ~15:30'da yayımlanır → İstanbul saatiyle 16:00'dan sonra günde bir kez. */
const RUN_HOUR = 16;

/** İstanbul tarihi (YYYY-MM-DD) ve saati. */
export function istanbulClock(now: Date): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** Bugün çalışmalı mı: saat ≥ 16 ve bugün henüz çalışmadı. */
export function shouldRunManualFx(now: Date, lastRunDate: string | null): boolean {
  const { date, hour } = istanbulClock(now);
  return hour >= RUN_HOUR && lastRunDate !== date;
}

interface KV { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<unknown> }

/** Zamanı geldiyse kurları çekip kaynaksız dövizli kartlara yazar. Kur alınamazsa bugünü işaretlemez (sonra tekrar dener). */
export async function runDailyManualFx(kv: KV, now = new Date()): Promise<{ ran: boolean; cards?: number }> {
  if (!shouldRunManualFx(now, await kv.get(LAST_KEY))) return { ran: false };
  const rates = await getTcmbRates(["USD", "EUR", "GBP"]);
  if (!Object.values(rates).some((r) => Number.isFinite(r) && r > 0)) throw new Error("TCMB kuru alınamadı.");
  const changed = await refreshManualFxRates(rates);
  let cards = 0;
  for (const t of changed) {
    cards += t.ids.length;
    for (let i = 0; i < t.ids.length; i += 500) await markPublicationsPendingSync(t.tenantId, t.ids.slice(i, i + 500)).catch(() => 0);
  }
  await kv.set(LAST_KEY, istanbulClock(now).date);
  return { ran: true, cards };
}
