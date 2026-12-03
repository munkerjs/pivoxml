"use server";
// SEO > Site Sağlığı: site listesi, son denetim, "şimdi denetle" (arka planda), sorunun ürünlerini Toplu SEO Editörü'ne gönderme.
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import {
  getSiteHealth, listGscSiteRows, siteHealthIssueMscIds, getSeoAutopilot, saveSeoAutopilot, approveSeoAutopilotTrial, resetSeoAutopilotTrial,
  seoAutopilotPlans, seoAutopilotBacklog, SEO_AUTOPILOT_RANKS, tenantHasModule, type SeoAutopilotRecord, type SeoAutopilotPlanBrief,
} from "@velocity/db";
import { normalizeAutopilotInput } from "@/lib/seoAutopilot/core";
import { runSeoAutopilot } from "@/lib/seoAutopilot/run";
import { resolveSeoModel } from "@/lib/seo/model";
import { runSiteHealth, type SiteHealthResult } from "@/lib/siteHealth/run";

async function ctx(): Promise<{ tid: string; userId: string }> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return { tid, userId: user.id };
}
const tenant = async () => (await ctx()).tid;
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export type HealthSite = { channelId: string; name: string; storeUrl: string; connected: boolean };
export async function healthSitesAction(): Promise<Res<HealthSite[]>> {
  return safe(async () => (await listGscSiteRows(await tenant())).filter((s) => s.purpose === "store")
    .map((s) => ({ channelId: s.channelId, name: s.name, storeUrl: s.storeUrl, connected: !!s.property })));
}

export type HealthView = { result: SiteHealthResult | null; checkedAt: string | null; running: boolean; lastError: string | null };
export async function healthViewAction(channelId: string): Promise<Res<HealthView>> {
  return safe(async () => {
    const r = await getSiteHealth(await tenant(), channelId);
    return { result: (r?.result as SiteHealthResult | null) ?? null, checkedAt: r?.checkedAt ?? null, running: !!r?.running, lastError: r?.lastError ?? null };
  });
}

/** Denetimi arka planda başlatır (1–3 dk); ekran durumu yoklar. */
export async function healthRunAction(channelId: string): Promise<Res<{ started: boolean }>> {
  return safe(async () => {
    const tid = await tenant();
    const cur = await getSiteHealth(tid, channelId);
    if (cur?.running) return { started: false };
    void runSiteHealth(tid, channelId).catch((e) => console.warn("[site-health]", (e as Error).message));
    return { started: true };
  });
}

export async function healthIssueIdsAction(channelId: string, key: string): Promise<Res<string[]>> {
  return safe(async () => siteHealthIssueMscIds(await tenant(), channelId, key, 1000));
}

// ── SEO Otopilot ──
export type AutopilotView = {
  rec: SeoAutopilotRecord | null;
  plans: SeoAutopilotPlanBrief[];
  monthSpentUsd: number;
  backlog: { label: string; count: number }[];
  model: { label: string; free: boolean } | null;
  modelError: string | null;
};
export async function autopilotViewAction(channelId: string): Promise<Res<AutopilotView>> {
  return safe(async () => {
    const tid = await tenant();
    const [rec, plans, backlog] = [await getSeoAutopilot(tid, channelId), await seoAutopilotPlans(tid, channelId, 10), await seoAutopilotBacklog(tid, channelId)];
    let model: AutopilotView["model"] = null, modelError: string | null = null;
    try {
      const m = await resolveSeoModel(tid);
      model = { label: m.label || m.model, free: m.inputUsdPerMillion === 0 && m.outputUsdPerMillion === 0 };
    } catch (e) { modelError = (e as Error).message; }
    return { rec, plans: plans.plans, monthSpentUsd: plans.monthSpentUsd, backlog: SEO_AUTOPILOT_RANKS.map((label, i) => ({ label, count: backlog[i] ?? 0 })), model, modelError };
  });
}

export async function autopilotSaveAction(channelId: string, input: { enabled: boolean; dailyLimit: number; monthlyBudgetUsd: number }): Promise<Res<SeoAutopilotRecord>> {
  return safe(async () => {
    const { tid, userId } = await ctx();
    const v = normalizeAutopilotInput(input);
    if (v.enabled) {
      if (!(await tenantHasModule(tid, "msc")) || !(await tenantHasModule(tid, "ai_integrations"))) throw new Error("Ürün kartları ve AI entegrasyonları modülleri gerekli.");
      await resolveSeoModel(tid); // model/anahtar yoksa açmadan söyle
    }
    return saveSeoAutopilot(tid, channelId, { ...v, userId });
  });
}

export async function autopilotTrialAction(channelId: string, op: "approve" | "reset"): Promise<Res<true>> {
  return safe(async () => {
    const tid = await tenant();
    if (op === "approve") await approveSeoAutopilotTrial(tid, channelId); else await resetSeoAutopilotTrial(tid, channelId);
    return true as const;
  });
}

/** Worker'ın 10 dk'lık turunu beklemeden bugünkü adımı hemen dene. */
export async function autopilotRunNowAction(channelId: string): Promise<Res<{ note: string }>> {
  return safe(async () => {
    const r = await runSeoAutopilot(await tenant(), channelId);
    if (!r.ok) throw new Error(r.error);
    return { note: r.note };
  });
}
