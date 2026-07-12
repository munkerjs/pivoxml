import { listFeedlessPublishedMscIds, listPublishedMscIds } from "@velocity/db";
import { syncManyPublished } from "../msc/publishCore";

/** Yayınlı MSC'lerin fiyat/stoğunu tüm kanallarına (site + pazaryeri) basar.
 *  scope="feedless" (varsayılan): yalnız feed'siz ürünler (periyodik cron).
 *  scope="all": tüm yayınlar (fiyat kuralı değişince yeniden fiyatlandırma).
 *  Worker'dan çağrılır → RELATIVE import (tsx "@/" alias'ını çözmez). */
export async function runManualSync(tenantId: string, scope: "feedless" | "all" = "feedless"): Promise<{ products: number; updated: number; failed: number }> {
  const ids = scope === "all" ? await listPublishedMscIds(tenantId) : await listFeedlessPublishedMscIds(tenantId);
  if (ids.length === 0) return { products: 0, updated: 0, failed: 0 };
  return syncManyPublished(tenantId, ids, "manual");
}
