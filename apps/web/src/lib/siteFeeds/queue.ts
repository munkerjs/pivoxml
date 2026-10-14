// Site feed işleri: BullMQ kuyruğu + zamanlayıcı (worker cron'u çağırır). Göreli import (worker-safe).
import { Queue, type ConnectionOptions } from "bullmq";
import { listEnabledSiteFeeds } from "@velocity/db";
import { connection } from "../feeds/queue";
import { refreshKey } from "./notify";

export const SITE_FEED_QUEUE = "site-feed-runs";
export type SiteFeedMode = "full" | "incremental" | "generate" | "refresh";
export interface SiteFeedJob { tenantId: string; channelId: string; mode: SiteFeedMode }
export const siteFeedQueue = new Queue<SiteFeedJob, void, "run">(SITE_FEED_QUEUE, { connection: connection as unknown as ConnectionOptions });

/** Kanal + mod başına tek iş (bekleyen/çalışan varsa yenisi eklenmez). */
export async function enqueueSiteFeed(tenantId: string, channelId: string, mode: SiteFeedMode): Promise<boolean> {
  const jobId = `${mode}-${channelId}`;
  const existing = await siteFeedQueue.getJob(jobId);
  if (existing) {
    const st = await existing.getState();
    if (st === "active" || st === "waiting" || st === "delayed") return false;
    await existing.remove().catch(() => {});
  }
  await siteFeedQueue.add("run", { tenantId, channelId, mode }, { jobId, removeOnComplete: true, removeOnFail: true, attempts: 1 });
  return true;
}

const H = 60 * 60_000;
/** İstanbul saati (0-23). */
const istanbulHour = (d = new Date()) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hourCycle: "h23" }).format(d));
export const DEFAULT_REFRESH_MINUTES = 120;
/** Saf karar: bu feed için şimdi hangi iş(ler) gerekli? refreshMinutes = siteden değişenleri okuma aralığı (en az 15 dk). */
export function dueSiteFeedModes(f: { fullSyncedAt: Date | null; incrementalSyncedAt: Date | null; dirtyAt: Date | null; generatedAt: Date | null; refreshMinutes?: number | null }, now = new Date()): SiteFeedMode[] {
  const every = Math.max(15, f.refreshMinutes ?? DEFAULT_REFRESH_MINUTES) * 60_000;
  const age = (d: Date | null) => (d ? now.getTime() - d.getTime() : Infinity);
  const modes: SiteFeedMode[] = [];
  if (!f.fullSyncedAt || age(f.fullSyncedAt) > 30 * H || (age(f.fullSyncedAt) > 20 * H && istanbulHour(now) >= 2 && istanbulHour(now) < 5)) modes.push("full");
  else if (age(f.incrementalSyncedAt) >= every - 30_000) modes.push("incremental"); // zamanlayıcı dakikalık → 30 sn tolerans
  // 30 sn toplama penceresi: toplu senkronda her üründe değil, dalga bitince bir kez üret (notify'daki 30 sn memo ile uyumlu).
  if (f.dirtyAt && (!f.generatedAt || f.dirtyAt > f.generatedAt) && age(f.dirtyAt) >= 30_000) modes.push("generate");
  return modes;
}
export async function scheduleSiteFeeds(): Promise<number> {
  let n = 0;
  for (const f of await listEnabledSiteFeeds()) {
    for (const mode of dueSiteFeedModes(f)) if (await enqueueSiteFeed(f.tenantId, f.channelId, mode)) n++;
    // Bildirilen (webhook / pivoxml yazımı) ürünler varsa tazele.
    if ((await connection.scard(refreshKey(f.channelId)).catch(() => 0)) > 0 && await enqueueSiteFeed(f.tenantId, f.channelId, "refresh")) n++;
  }
  return n;
}
