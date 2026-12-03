// SEO Otopilot — günde bir (İstanbul) site başına Toplu SEO planı kurar ve onaylar (worker-güvenli: göreli import).
// İlk tur 20 ürünlük deneme; kullanıcı onaylayınca her gün günlük adet kadar ürün. Üretim/kayıt/siteye gönderim
// mevcut Toplu SEO motorunda (seo-content-runs) — burada yalnız seçim + plan.
import {
  getSeoAutopilot, markSeoAutopilotRun, seoAutopilotPlans, pickSeoAutopilotMscIds, createSeoPlan, approveSeoPlan,
  deleteSeoPlan, tenantHasModule, createNotification, getDb, type SeoPlanConfig,
} from "@velocity/db";
import { sql } from "drizzle-orm";
import { resolveSeoModel } from "../seo/model";
import { DEFAULT_SEO_PROMPT } from "../seo/prompt";
import { estimateSeoPlan } from "../seo/content";
import { seoDueDates } from "../seo/schedule";
import { autopilotStep, autopilotPlanName, fitCountToBudget, istanbulDay, AUTOPILOT_DAILY_MIN } from "./core";

export type AutopilotRun = { ok: true; planId: string | null; note: string } | { ok: false; error: string };

async function siteName(channelId: string): Promise<string> {
  const r = (await getDb().execute(sql`SELECT name FROM channels WHERE id = ${channelId}::uuid`)) as unknown;
  const rows = ((r as { rows?: { name: string }[] }).rows ?? r) as { name: string }[];
  return String(rows[0]?.name ?? "Site");
}

export function planConfig(ids: string[], model: SeoPlanConfig["model"], budgetUsd: number, channelId: string, trial: boolean): SeoPlanConfig {
  const start = new Date();
  // Deneme hızlı bitsin (2 sa), günlük plan güne yayılsın (20 sa) — siteyi ve AI kotasını dövmeden.
  const end = new Date(start.getTime() + (trial ? 2 : 20) * 3_600_000);
  return {
    selection: { mode: "explicit", filter: { kind: "group", op: "and", children: [] } as SeoPlanConfig["selection"]["filter"], includeIds: ids, excludeIds: [] },
    fields: { longDescription: "improve", shortDescription: "fill_empty", metaTitle: "fill_empty", metaDescription: "fill_empty" },
    useSupplierSource: true,
    method: "direct",
    prompt: { text: DEFAULT_SEO_PROMPT, version: 1 },
    model,
    budgetUsd,
    schedule: { startAt: start.toISOString(), endAt: end.toISOString(), timezone: "Europe/Istanbul", workStartHour: 0, workEndHour: 24 },
    targetKeywords: [],
    internalLinks: [],
    autopilot: { channelId, ...(trial ? { trial: true } : {}) },
  };
}

export async function runSeoAutopilot(tenantId: string, channelId: string, now = new Date()): Promise<AutopilotRun> {
  const day = istanbulDay(now);
  const rec = await getSeoAutopilot(tenantId, channelId);
  if (!rec?.enabled || !rec.enabledBy) return { ok: true, planId: null, note: "Otopilot kapalı." };
  if (rec.lastRunDay === day) return { ok: true, planId: null, note: rec.lastNote ?? "Bugünün planı zaten kuruldu." };
  // Hata günü KAPATMAZ (ayar düzelince sonraki turda sürer; hatalar AI çağrısından önce olur → maliyetsiz). Hata ekranda görünür.
  let draftId: string | null = null;
  const fail = async (error: string) => {
    if (draftId) await deleteSeoPlan(tenantId, draftId).catch(() => {});
    await markSeoAutopilotRun(tenantId, channelId, { day: null, error });
    return { ok: false as const, error };
  };
  try {
    if (!(await tenantHasModule(tenantId, "msc")) || !(await tenantHasModule(tenantId, "ai_integrations")))
      return await fail("Ürün kartları ve AI entegrasyonları modülleri gerekli.");
    const model = await resolveSeoModel(tenantId);
    const freeModel = model.inputUsdPerMillion === 0 && model.outputUsdPerMillion === 0;
    const { plans, monthSpentUsd } = await seoAutopilotPlans(tenantId, channelId, 50);
    const statusOf = (id: string | null) => (id ? (plans.find((p) => p.id === id)?.status ?? null) : null);
    const remainingUsd = Math.max(0, rec.monthlyBudgetUsd - monthSpentUsd);
    const step = autopilotStep({
      enabled: rec.enabled, dailyLimit: rec.dailyLimit, trialPlanId: rec.trialPlanId, trialApproved: rec.trialApproved,
      trialStatus: statusOf(rec.trialPlanId), lastStatus: statusOf(rec.lastPlanId), remainingUsd, freeModel,
    });
    // Beklerken günü KAPATMA: deneme onayı / önceki plan gün içinde biter → sonraki turda (10 dk) sürer.
    if (step.kind === "wait") {
      await markSeoAutopilotRun(tenantId, channelId, { day: null, note: step.reason });
      return { ok: true, planId: null, note: step.reason };
    }
    const trial = step.kind === "trial";
    let picked = (await pickSeoAutopilotMscIds(tenantId, channelId, step.count)).map((x) => x.id);
    if (!picked.length) {
      const note = "İyileştirilecek ürün kalmadı (son 90 günde işlenenler atlandı).";
      await markSeoAutopilotRun(tenantId, channelId, { day, note });
      return { ok: true, planId: null, note };
    }
    const budget = freeModel ? Math.max(1, remainingUsd) : remainingUsd;
    const name = autopilotPlanName(trial ? "trial" : "daily", day, await siteName(channelId));
    let plan = await createSeoPlan(tenantId, { name, config: planConfig(picked, model, budget, channelId, trial) });
    draftId = plan.id;
    const est = estimateSeoPlan(plan.selection.products, plan.config);
    if (est.upperUsd > budget) {
      // Temkinli tahmin bütçeyi aşıyor → ürün sayısını küçült, taslağı yeniden kur.
      const n = fitCountToBudget(picked.length, est.upperUsd, budget);
      await deleteSeoPlan(tenantId, plan.id).catch(() => {});
      draftId = null;
      if (n < Math.min(AUTOPILOT_DAILY_MIN, picked.length)) {
        const note = "Bu ayın otopilot bütçesi bugünkü ürünlere yetmiyor; ay başında sürer ya da bütçeyi artırın.";
        await markSeoAutopilotRun(tenantId, channelId, { day, note });
        return { ok: true, planId: null, note };
      }
      picked = picked.slice(0, n);
      plan = await createSeoPlan(tenantId, { name, config: planConfig(picked, model, budget, channelId, trial) });
      draftId = plan.id;
    }
    const approved = await approveSeoPlan(tenantId, plan.id, plan.version, rec.enabledBy, seoDueDates(plan.selection.total, plan.config.schedule));
    draftId = null;
    const note = trial
      ? `Deneme planı kuruldu: ${picked.length} ürün. Sonuçları inceleyip onaylayınca her gün ${rec.dailyLimit} ürün işlenir.`
      : `Bugünün planı kuruldu: ${picked.length} ürün.`;
    await markSeoAutopilotRun(tenantId, channelId, { day, planId: approved.id, trialPlanId: trial ? approved.id : null, note });
    await createNotification(tenantId, {
      title: trial ? "SEO Otopilot denemesi başladı" : "SEO Otopilot bugünkü ürünleri işliyor",
      body: note, level: "info", link: "/seo/health",
    }).catch(() => {});
    return { ok: true, planId: approved.id, note };
  } catch (e) {
    return await fail((e as Error).message || "Otopilot planı kurulamadı.");
  }
}
