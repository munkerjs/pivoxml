import { listFeedlessPublishedMscIds, listPublishedMscIds, listChannelPublishedMscIds } from "@velocity/db";
import { syncManyPublished } from "../msc/publishCore";

/** Yayınlı MSC'lerin fiyat/stoğunu tüm kanallarına (site + pazaryeri) basar.
 *  channelId verilirse: YALNIZ o kanala yayınlanmış ürünler (site detayı "Tüm Yayınları Yeniden Gönder").
 *  scope="feedless" (varsayılan): yalnız feed'siz ürünler (periyodik cron).
 *  scope="all": tüm yayınlar (fiyat kuralı değişince yeniden fiyatlandırma).
 *  Worker'dan çağrılır → RELATIVE import (tsx "@/" alias'ını çözmez). */
export async function runManualSync(tenantId: string, scope: "feedless" | "all" = "feedless", channelId?: string): Promise<{ products: number; updated: number; failed: number }> {
  const ids = channelId
    ? await listChannelPublishedMscIds(tenantId, channelId)
    : scope === "all"
      ? await listPublishedMscIds(tenantId)
      : await listFeedlessPublishedMscIds(tenantId);
  if (ids.length === 0) return { products: 0, updated: 0, failed: 0 };
  return syncManyPublished(tenantId, ids, "manual");
}
