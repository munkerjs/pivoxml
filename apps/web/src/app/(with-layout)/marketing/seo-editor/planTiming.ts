import type { SeoPlanConfig, SeoProgress } from "@velocity/db";
import { nextSeoWorkTime } from "../../../../lib/seo/schedule";
export function seoPlanTiming(
  status: string,
  schedule: SeoPlanConfig["schedule"],
  progress: Partial<SeoProgress> = {},
  now = new Date()
): string {
  if (status === "completed") {
    if (!progress.finishedAt) return "Tamamlandı";
    const date = new Date(progress.finishedAt);
    if (!Number.isFinite(date.getTime())) return "Tamamlandı";
    return `Tamamlandı · ${new Intl.DateTimeFormat("tr-TR", { timeZone: schedule.timezone, dateStyle: "short", timeStyle: "short" }).format(date)}`;
  }
  if (status !== "running")
    return (
      (
        {
          draft: "Onay bekliyor",
          paused: "Duraklatıldı",
          budget_paused: "Bütçe bekliyor",
          cancelled: "İptal edildi",
        } as Record<string, string>
      )[status] ?? ""
    );
  if ((progress.activeItems ?? 0) > 0) return "Ürün işleniyor";
  if (!progress.nextDueAt) return "Durum güncelleniyor";
  const due = Date.parse(progress.nextDueAt);
  if (!Number.isFinite(due)) return "Durum güncelleniyor";
  const next = nextSeoWorkTime(
    schedule,
    new Date(Math.max(now.getTime(), due))
  );
  const minutes = Math.ceil((next.getTime() - now.getTime()) / 60000);
  return minutes > 0
    ? `Sonraki işlem yaklaşık ${minutes.toLocaleString("tr-TR")} dk sonra`
    : "Sırada · çalışma bekleniyor";
}
