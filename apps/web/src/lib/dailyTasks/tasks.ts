// Günlük Görevler — saf mantık (istemci de import eder): görev tanımları, bugünkü ilerleme, seri (streak).
// Sayımlar veritabanındaki kullanıcı kararlarından gelir (getDailyTaskCounts); görev "bekleyen iş yoksa" tamam sayılır.
import type { DailyTaskCounts } from "@velocity/db";

export type TaskKey = "competition" | "suggestions";
export interface DailyTask {
  key: TaskKey; title: string; description: string; href: string; cta: string;
  target: number; doneToday: number; pending: number;
  /** done = hedef tuttu · empty = bugün yapılacak iş yok · todo = devam */
  status: "done" | "empty" | "todo";
}

/** Günlük hedefler (adet karar). */
export const DAILY_TARGETS: Record<TaskKey, number> = { competition: 10, suggestions: 10 };

/** enabled: paket modülü kapalı olan görev listeye girmez (ör. Rakip Fiyat Takibi yoksa öneri görevi). */
export function buildDailyTasks(c: DailyTaskCounts, enabled: Partial<Record<TaskKey, boolean>> = {}): { tasks: DailyTask[]; streak: number; today: string } {
  const today = c.history[c.history.length - 1] ?? { day: "", competition: 0, suggestions: 0 };
  // Bekleyen belirsiz eşleşme yoksa görev AI hakeminin kararlarını gözden geçirmeye döner (AI yanılabilir; "aynı" dedikleri kıyasa girer).
  const review = c.pending.competitionPairs === 0;
  const defs: Omit<DailyTask, "status">[] = [
    review ? {
      key: "competition", title: "Rekabet Analizi: AI kararlarını gözden geçir",
      description: "AI hakeminin “aynı ürün” dediği eşleşmeleri görsel karşılaştırmayla kontrol et; doğruysa onayla, yanlışsa çevir. Onaylanan eşleşmeler fiyat kıyasına ve “daha ucuzu var” uyarılarına girer.",
      href: "/msc/competition?view=pending&mode=ai_yes", cta: "AI kararlarına git",
      target: DAILY_TARGETS.competition, doneToday: today.competition, pending: c.pending.competitionAiReview,
    } : {
      key: "competition", title: "Rekabet Analizi: belirsiz eşleşmeleri karara bağla",
      description: "Sistemin emin olamadığı tedarikçi eşleşmelerini görsel karşılaştırmayla Aynı / Farklı olarak işaretle. Her karar fiyat kıyasını ve “daha ucuzu var” uyarılarını doğrulaştırır.",
      href: "/msc/competition?view=pending", cta: "Onay bekleyenlere git",
      target: DAILY_TARGETS.competition, doneToday: today.competition, pending: c.pending.competitionPairs,
    },
    {
      key: "suggestions", title: "Rakip Fiyat Takibi: ürün önerilerini karara bağla",
      description: "Rakip sitelerde bulunan ürünlerini takibe al ya da yanlış eşleşmeyi reddet. Takibe aldıkların fiyat karşılaştırmasına ve otomatik fiyatlamaya girer.",
      href: "/pricing-rules/competitors?tab=suggestions", cta: "Ürün önerilerine git",
      target: DAILY_TARGETS.suggestions, doneToday: today.suggestions, pending: c.pending.suggestions,
    },
  ];
  const tasks: DailyTask[] = defs.filter((d) => enabled[d.key] !== false).map((d) => ({ ...d, status: d.doneToday >= d.target ? "done" : d.pending === 0 ? "empty" : "todo" }));
  // Seri: geriye doğru, (bugün yapılacak işi olan) tüm görevlerin hedefinin tuttuğu ardışık günler. Bugün henüz bitmediyse dünden sayılır.
  const required = tasks.filter((t) => t.status !== "empty");
  const dayOk = (h: DailyTaskCounts["history"][number]) => required.length > 0 && required.every((t) => (t.key === "competition" ? h.competition : h.suggestions) >= t.target);
  let streak = 0;
  const hist = [...c.history];
  if (hist.length && !dayOk(hist[hist.length - 1])) hist.pop();
  for (let i = hist.length - 1; i >= 0 && dayOk(hist[i]); i--) streak++;
  return { tasks, streak, today: today.day };
}
