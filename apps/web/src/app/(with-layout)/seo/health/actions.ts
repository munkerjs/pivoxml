"use server";
// SEO > Site Sağlığı: site listesi, son denetim, "şimdi denetle" (arka planda), sorunun ürünlerini Toplu SEO Editörü'ne gönderme.
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { getSiteHealth, listGscSiteRows, siteHealthIssueMscIds } from "@velocity/db";
import { runSiteHealth, type SiteHealthResult } from "@/lib/siteHealth/run";

async function tenant(): Promise<string> {
  const session = await auth();
  const user = session?.user as { id?: string; memberships?: { tenantId: string; role: string }[] } | undefined;
  const tid = await currentTenantId();
  if (!user?.id || !tid || !user.memberships?.some((m) => m.tenantId === tid && m.role !== "supplier")) throw new Error("Bu işlem için yetkili oturum gerekiyor.");
  return tid;
}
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
