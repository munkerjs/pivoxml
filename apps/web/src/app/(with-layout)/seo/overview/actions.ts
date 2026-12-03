"use server";
// SEO > Gösterge Paneli: tek çağrıda site sağlığı, Search Console trafiği, otopilotlar (yalnız okur, dış istek YOK).
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import {
  listGscSiteRows, getSiteHealth, seoDashboardTraffic, getSeoAutopilot, seoAutopilotPlans, getBlogAutopilot, listBlogAutopilotPosts,
  type SeoTraffic,
} from "@velocity/db";
import type { SiteHealthResult } from "@/lib/siteHealth/run";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
type Res<T> = { ok: true; data: T } | { ok: false; error: string };
const safe = async <T,>(fn: () => Promise<T>): Promise<Res<T>> => { try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: (e as Error).message || "İşlem başarısız." }; } };

export type DashSite = { channelId: string; name: string; connected: boolean };
export async function dashSitesAction(): Promise<Res<DashSite[]>> {
  return safe(async () => (await listGscSiteRows(await tenant())).filter((s) => s.purpose === "store").map((s) => ({ channelId: s.channelId, name: s.name, connected: !!s.property })));
}

export type DashView = {
  health: SiteHealthResult | null; checkedAt: string | null; traffic: SeoTraffic;
  seoAuto: { enabled: boolean; trialApproved: boolean; monthSpentUsd: number; monthDone: number; monthTotal: number; lastNote: string | null; lastError: string | null } | null;
  blogAuto: { enabled: boolean; postsPerWeek: number; total: number; last7: number; lastTitle: string | null; lastError: string | null } | null;
};

export async function dashViewAction(channelId: string): Promise<Res<DashView>> {
  return safe(async () => {
    const tid = await tenant();
    const [h, traffic, sa, plans, ba, posts] = await Promise.all([
      getSiteHealth(tid, channelId), seoDashboardTraffic(tid, channelId), getSeoAutopilot(tid, channelId), seoAutopilotPlans(tid, channelId, 40),
      getBlogAutopilot(tid, channelId), listBlogAutopilotPosts(tid, channelId, 1),
    ]);
    const monthStart = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" }).format(new Date());
    const month = plans.plans.filter((p) => p.createdAt.slice(0, 7) >= monthStart);
    return {
      health: (h?.result as SiteHealthResult | null) ?? null, checkedAt: h?.checkedAt ?? null, traffic,
      seoAuto: sa ? {
        enabled: sa.enabled, trialApproved: sa.trialApproved, monthSpentUsd: plans.monthSpentUsd,
        monthDone: month.reduce((a, p) => a + p.completed, 0), monthTotal: month.reduce((a, p) => a + p.total, 0), lastNote: sa.lastNote, lastError: sa.lastError,
      } : null,
      blogAuto: ba ? { enabled: ba.enabled, postsPerWeek: ba.postsPerWeek, total: posts.total, last7: posts.last7, lastTitle: posts.posts[0]?.title ?? null, lastError: ba.lastError } : null,
    };
  });
}
