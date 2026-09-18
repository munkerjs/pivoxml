import type { SeoPlanConfig, SeoPlanStatus, SeoProgress } from "@velocity/db";
/** Gözlenen işlem hızıyla tahmin; hatalar başarı sayılmaz, ayrı raporlanır. */
export function seoForecast(
  progress: SeoProgress,
  schedule: SeoPlanConfig["schedule"],
  status: SeoPlanStatus,
  now = new Date()
) {
  const processed =
    progress.completed +
    progress.failed +
    progress.review +
    progress.skipped +
    progress.unknown;
  const remaining = Math.max(0, progress.total - processed);
  const target = Date.parse(schedule.endAt),
    start = Date.parse(schedule.startAt);
  const delayed = now.getTime() > target && remaining > 0;
  if (!remaining)
    return {
      remaining,
      processed,
      estimatedAt: null,
      delayed,
      reason: "İşlenecek ürün kalmadı.",
    };
  if (status !== "running")
    return {
      remaining,
      processed,
      estimatedAt: null,
      delayed,
      reason:
        "Plan çalışmıyor; devam zamanı bilinmediği için bitiş tahmini yok.",
    };
  if (!processed || now.getTime() <= start)
    return {
      remaining,
      processed,
      estimatedAt: null,
      delayed,
      reason: "Bitiş tahmini için henüz yeterli gerçekleşen işlem yok.",
    };
  const elapsed = now.getTime() - start;
  let estimated = now.getTime() + (elapsed / processed) * remaining;
  if (!Number.isFinite(estimated) || estimated - now.getTime() > 366 * 86400000)
    return {
      remaining,
      processed,
      estimatedAt: null,
      delayed,
      reason: "Gözlenen hız güvenilir bir bitiş tahmini için yetersiz.",
    };
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: schedule.timezone,
    hour: "2-digit",
    hourCycle: "h23",
  });
  // Takvim hızıyla bulunan zamanı, bir sonraki izin verilen çalışma penceresine taşır.
  for (let i = 0; i < 24 * 4; i++) {
    const h = Number(fmt.format(new Date(estimated)));
    if (h >= schedule.workStartHour && h < schedule.workEndHour) break;
    estimated = Math.ceil((estimated + 1) / (15 * 60000)) * 15 * 60000;
  }
  return {
    remaining,
    processed,
    estimatedAt: new Date(estimated).toISOString(),
    delayed: estimated > target || delayed,
    reason:
      "Gerçekleşen işlem / geçen takvim süresi hızına göre yaklaşık tahmin; hatalar başarı sayılmaz.",
  };
}
