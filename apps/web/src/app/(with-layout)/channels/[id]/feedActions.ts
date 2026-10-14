"use server";
import { ensureSiteFeed, updateSiteFeed, getChannel, type SiteFeedSettings } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueSiteFeed, type SiteFeedMode } from "@/lib/siteFeeds/queue";

async function tid(): Promise<string> {
  const t = await currentTenantId();
  if (!t) throw new Error("Oturum yok.");
  return t;
}
const base = () => (process.env.APP_URL || process.env.PUBLIC_APP_URL || "").replace(/\/+$/, "");

export interface SiteFeedView {
  enabled: boolean; settings: SiteFeedSettings; googleUrl: string; akakceUrl: string;
  fullSyncedAt: string | null; incrementalSyncedAt: string | null; generatedAt: string | null; syncError: string | null;
  productCount: number; stats: { items?: number; skipped?: Record<string, number>; googleBytes?: number; akakceBytes?: number };
  siteThreshold: number;
}
export async function getSiteFeedAction(channelId: string): Promise<SiteFeedView> {
  const t = await tid();
  const [f, ch] = await Promise.all([ensureSiteFeed(t, channelId), getChannel(t, channelId)]);
  const root = `${base()}/api/feeds/${f.token}`;
  return {
    enabled: f.enabled, settings: f.settings, googleUrl: `${root}/google.xml`, akakceUrl: `${root}/akakce.xml`,
    fullSyncedAt: f.fullSyncedAt?.toISOString() ?? null, incrementalSyncedAt: f.incrementalSyncedAt?.toISOString() ?? null,
    generatedAt: f.generatedAt?.toISOString() ?? null, syncError: f.syncError, productCount: f.productCount,
    stats: f.stats as SiteFeedView["stats"], siteThreshold: Number(ch?.settings?.freeShipping?.threshold ?? 0),
  };
}
export async function setSiteFeedEnabledAction(channelId: string, enabled: boolean): Promise<{ ok: boolean }> {
  const t = await tid();
  await ensureSiteFeed(t, channelId);
  await updateSiteFeed(t, channelId, { enabled });
  if (enabled) await enqueueSiteFeed(t, channelId, "full"); // açılınca hemen ilk tam senkron + üretim
  return { ok: true };
}
export async function saveSiteFeedSettingsAction(channelId: string, s: SiteFeedSettings): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  const n = (v: unknown) => (v === "" || v == null ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  await updateSiteFeed(t, channelId, { settings: {
    brandFallback: String(s.brandFallback ?? "").trim().slice(0, 120), googleCategory: String(s.googleCategory ?? "").trim().slice(0, 300),
    akakceFreeMin: n(s.akakceFreeMin), akakceFlatCost: n(s.akakceFlatCost),
  } });
  return { ok: true };
}
export async function runSiteFeedAction(channelId: string, mode: SiteFeedMode): Promise<{ ok: boolean; queued: boolean }> {
  const t = await tid();
  return { ok: true, queued: await enqueueSiteFeed(t, channelId, mode) };
}
export async function regenerateSiteFeedTokenAction(channelId: string): Promise<{ ok: boolean }> {
  await updateSiteFeed(await tid(), channelId, { regenerateToken: true });
  return { ok: true };
}
