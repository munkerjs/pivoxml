// Worker iş işleyicisi: senkron + (gerekirse) üretim. Hata kanal feed kaydına yazılır (panelde görünür).
import { ensureSiteFeed, setSiteFeedSync } from "@velocity/db";
import { fullSync, incrementalSync, refreshProducts, regenerateSiteFeed } from "./sync";
import type { SiteFeedJob } from "./queue";

export async function runSiteFeedJob(job: SiteFeedJob): Promise<void> {
  const { tenantId: tid, channelId, mode } = job;
  try {
    if (mode === "full") await fullSync(tid, channelId);
    else if (mode === "refresh") await refreshProducts(tid, channelId);
    else if (mode === "incremental") {
      const f = await ensureSiteFeed(tid, channelId);
      await incrementalSync(tid, channelId, f.incrementalSyncedAt ?? f.fullSyncedAt ?? new Date(0));
    }
    // Senkron ayna değiştirdiyse ya da açık üretim istendiyse hemen üret (dirty bekletmeden).
    if (mode === "generate" || mode === "full") await regenerateSiteFeed(tid, channelId);
  } catch (e) {
    await setSiteFeedSync(tid, channelId, { syncError: ((e as Error).message || "Feed işi tamamlanamadı").slice(0, 300) }).catch(() => {});
    throw e;
  }
}
