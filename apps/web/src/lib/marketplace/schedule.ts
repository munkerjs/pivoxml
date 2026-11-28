// Pazaryeri fiyat/stok gönderim zamanlaması (Ayarlar > Gönderim zamanlaması). SAF hesap + worker içi "gönderim penceresi".
//  instant  : değişiklik olunca (varsayılan; eski davranış)
//  interval : X saatte bir toplu
//  times    : günün belirli saatlerinde (İstanbul)
//  manual   : yalnız elle ("Şimdi gönder")
// Zamanlanmış kanalda OTOMATİK senkron (feed/drain) değişikliği hemen göndermez, bekletir (pending kalır); worker
// zamanı gelince pencereyi açıp bekleyenleri toplu gönderir. Elle yapılan işlemler (eşleştirme, panelden düzenleme) hemen gider.
// DİKKAT: worker tsx "@/" alias'ını çözmez → relative import yok (saf dosya).

export type MpScheduleMode = "instant" | "interval" | "times" | "manual";
export interface MpSchedule { mode: MpScheduleMode; everyHours?: number; times?: string[] }

export const MP_SCHEDULE_HOURS = [1, 2, 3, 4, 6, 8, 12, 24] as const;

/** Girdiyi temizler (geçersiz → instant). Saatler "SS:DD", sıralı, tekil, en çok 12. */
export function normalizeMpSchedule(v: unknown): MpSchedule {
  const o = (v ?? {}) as Partial<MpSchedule>;
  const mode: MpScheduleMode = o.mode === "interval" || o.mode === "times" || o.mode === "manual" ? o.mode : "instant";
  if (mode === "interval") {
    const h = Number(o.everyHours);
    return { mode, everyHours: (MP_SCHEDULE_HOURS as readonly number[]).includes(h) ? h : 4 };
  }
  if (mode === "times") {
    const times = [...new Set((o.times ?? []).map((t) => String(t).trim()).filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort().slice(0, 12);
    return times.length ? { mode, times } : { mode: "interval", everyHours: 4 };
  }
  return { mode };
}

/** İstanbul (UTC+3, yaz saati yok) saat dilimindeki "SS:DD"nin verilen güne denk gelen UTC anı. */
function istanbulSlot(dayUtcMs: number, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(dayUtcMs + 3 * 3600_000); // İstanbul takvim günü
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m) - 3 * 3600_000;
}

/** Şu an gönderim turu zamanı geldi mi? lastRun = son tur (ISO) — yoksa hemen. */
export function mpScheduleDue(s: MpSchedule, lastRun: string | null, now = Date.now()): boolean {
  const last = lastRun ? Date.parse(lastRun) : NaN;
  if (s.mode === "interval") return !Number.isFinite(last) || now - last >= (s.everyHours ?? 4) * 3600_000 - 60_000;
  if (s.mode === "times") {
    // Şu ana kadarki EN SON planlı saat (bugün ya da dün); son tur ondan önceyse zamanı gelmiştir.
    let latest = -Infinity;
    for (const t of s.times ?? []) for (const day of [now, now - 86400_000]) {
      const at = istanbulSlot(day, t);
      if (at <= now && at > latest) latest = at;
    }
    if (latest === -Infinity) return false;
    return !Number.isFinite(last) || last < latest;
  }
  return false;
}

/** Sonraki tur (gösterim için; instant/manual → null). */
export function mpScheduleNext(s: MpSchedule, lastRun: string | null, now = Date.now()): number | null {
  if (s.mode === "interval") {
    const last = lastRun ? Date.parse(lastRun) : NaN;
    return Number.isFinite(last) ? Math.max(now, last + (s.everyHours ?? 4) * 3600_000) : now;
  }
  if (s.mode === "times") {
    let best = Infinity;
    for (const t of s.times ?? []) for (const day of [now, now + 86400_000]) {
      const at = istanbulSlot(day, t);
      if (at > now && at < best) best = at;
    }
    return Number.isFinite(best) ? best : null;
  }
  return null;
}

// ————— Worker içi gönderim penceresi (aynı süreçte: zamanlama turu açar, publishCore kapıda bakar) —————
const open = new Set<string>();
export function isMpWindowOpen(channelId: string): boolean { return open.has(channelId); }
export async function withMpWindow<T>(channelId: string, fn: () => Promise<T>): Promise<T> {
  open.add(channelId);
  try { return await fn(); } finally { open.delete(channelId); }
}

/** Otomatik gönderim bu kanalda şimdi bekletilmeli mi? (zamanlanmış + pencere kapalı) */
export function mpShouldHold(s: MpSchedule | null | undefined, channelId: string): boolean {
  return !!s && s.mode !== "instant" && !open.has(channelId);
}
