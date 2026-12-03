// SEO Otopilot — SAF kurallar (istemci de import eder). Ne zaman deneme / günlük plan kurulur, bütçeye kaç ürün sığar.

export const AUTOPILOT_TRIAL_SIZE = 20;
export const AUTOPILOT_DAILY_MIN = 10;
export const AUTOPILOT_DAILY_MAX = 1000;
export const AUTOPILOT_BUDGET_MAX = 1000;
/** Tarifeli modelde bu tutarın altında kalan bütçeyle plan kurulmaz. */
export const AUTOPILOT_MIN_SPEND_USD = 0.05;

/** İstanbul takvim günü (YYYY-MM-DD). */
export function istanbulDay(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export interface AutopilotInput { enabled: boolean; dailyLimit: number; monthlyBudgetUsd: number }

export function normalizeAutopilotInput(x: unknown): AutopilotInput {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const daily = Math.round(Number(o.dailyLimit));
  const budget = Number(o.monthlyBudgetUsd);
  if (!Number.isFinite(daily) || daily < AUTOPILOT_DAILY_MIN || daily > AUTOPILOT_DAILY_MAX)
    throw new Error(`Günlük ürün sayısı ${AUTOPILOT_DAILY_MIN}–${AUTOPILOT_DAILY_MAX} arasında olmalı.`);
  if (!Number.isFinite(budget) || budget < 0 || budget > AUTOPILOT_BUDGET_MAX)
    throw new Error(`Aylık bütçe 0–${AUTOPILOT_BUDGET_MAX} USD arasında olmalı.`);
  return { enabled: o.enabled === true, dailyLimit: daily, monthlyBudgetUsd: Math.round(budget * 100) / 100 };
}

/** Plan hâlâ iş yapıyor ya da elle/bütçeyle durdurulmuş → yeni plan kurulmaz. */
export const isPlanOpen = (status: string | null | undefined) =>
  status === "draft" || status === "running" || status === "paused" || status === "budget_paused";

export interface AutopilotState {
  enabled: boolean;
  dailyLimit: number;
  trialPlanId: string | null;
  trialApproved: boolean;
  /** Deneme planının durumu (yoksa null). */
  trialStatus: string | null;
  /** Son kurulan planın durumu (yoksa null). */
  lastStatus: string | null;
  remainingUsd: number;
  /** Modelin tarifesi 0 (ücretsiz rota) → bütçe sınırı uygulanmaz. */
  freeModel: boolean;
}

export type AutopilotStep =
  | { kind: "trial" | "daily"; count: number }
  | { kind: "wait"; reason: string };

export function autopilotStep(s: AutopilotState): AutopilotStep {
  if (!s.enabled) return { kind: "wait", reason: "Otopilot kapalı." };
  if (isPlanOpen(s.lastStatus)) {
    return {
      kind: "wait",
      reason: s.lastStatus === "paused" ? "Son plan elle duraklatılmış; Toplu SEO Editörü'nden sürdürün ya da iptal edin."
        : s.lastStatus === "budget_paused" ? "Son plan bütçe nedeniyle durdu; Toplu SEO Editörü'nden kontrol edin."
        : "Önceki plan hâlâ sürüyor.",
    };
  }
  if (!s.freeModel && s.remainingUsd < AUTOPILOT_MIN_SPEND_USD) return { kind: "wait", reason: "Bu ayın otopilot bütçesi doldu; ay başında sürer." };
  if (!s.trialPlanId) return { kind: "trial", count: AUTOPILOT_TRIAL_SIZE };
  if (!s.trialApproved)
    return { kind: "wait", reason: isPlanOpen(s.trialStatus) ? "Deneme (ilk 20 ürün) sürüyor." : "Deneme sonuçları onayınızı bekliyor." };
  return { kind: "daily", count: Math.max(AUTOPILOT_DAILY_MIN, Math.min(AUTOPILOT_DAILY_MAX, Math.round(s.dailyLimit))) };
}

/** Temkinli tahmin bütçeyi aşıyorsa ürün sayısını orantılı küçült (%5 pay). 0 → bugün plan yok. */
export function fitCountToBudget(count: number, upperUsd: number, remainingUsd: number): number {
  if (!(upperUsd > 0) || upperUsd <= remainingUsd) return count;
  if (!(remainingUsd > 0)) return 0;
  return Math.max(0, Math.floor((count * remainingUsd * 0.95) / upperUsd));
}

/** Toplu SEO Editörü listesinde görünen plan adı. */
export function autopilotPlanName(kind: "trial" | "daily", day: string, siteName: string): string {
  return `SEO Otopilot · ${siteName.slice(0, 80)} · ${day}${kind === "trial" ? " · deneme" : ""}`;
}
