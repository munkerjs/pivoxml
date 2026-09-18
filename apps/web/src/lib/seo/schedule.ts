import type { SeoPlanConfig } from "@velocity/db";
/** Dakika slotlarını yerel saate göre süzer; DST dönüşü çift saat de gerçek UTC slotudur. */
export function seoDueDates(
  count: number,
  schedule: SeoPlanConfig["schedule"]
): string[] {
  if (!Number.isInteger(count) || count < 0 || count > 50000)
    throw new Error("Ürün sayısı geçersiz.");
  const start = Date.parse(schedule.startAt),
    end = Date.parse(schedule.endAt);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 366 * 86400000
  )
    throw new Error("Plan tarih aralığı geçersiz.");
  if (
    !Number.isInteger(schedule.workStartHour) ||
    !Number.isInteger(schedule.workEndHour) ||
    schedule.workStartHour < 0 ||
    schedule.workEndHour > 24 ||
    schedule.workStartHour >= schedule.workEndHour
  )
    throw new Error("Çalışma saatleri geçersiz.");
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: schedule.timezone,
    hour: "2-digit",
    hourCycle: "h23",
  });
  const slots: number[] = [];
  for (let t = Math.ceil(start / 60000) * 60000; t < end; t += 60000) {
    const h = Number(fmt.format(new Date(t)));
    if (h >= schedule.workStartHour && h < schedule.workEndHour) slots.push(t);
  }
  if (count && !slots.length)
    throw new Error("Seçilen tarihlerde çalışma aralığı yok.");
  return Array.from({ length: count }, (_, i) =>
    new Date(slots[Math.floor((i * slots.length) / count)]).toISOString()
  );
}

/** Hedef bitiş geçmiş olsa bile devam işleri yalnız çalışma saatlerinde yürür. */
export function nextSeoWorkTime(schedule: SeoPlanConfig['schedule'], now: Date): Date {
  const start = Date.parse(schedule.startAt);
  let time = Math.max(now.getTime(), start);
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: schedule.timezone, hour: '2-digit', hourCycle: 'h23' });
  for (let i = 0; i < 3 * 1440; i++) {
    const hour = Number(fmt.format(new Date(time)));
    if (hour >= schedule.workStartHour && hour < schedule.workEndHour) return new Date(time);
    time = Math.floor(time / 60000) * 60000 + 60000;
  }
  throw new Error('Çalışma penceresi bulunamadı.');
}
