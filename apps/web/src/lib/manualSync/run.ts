import { listFeedlessPublishedMscIds } from "@velocity/db";
import { syncManyPublished } from "../msc/publishCore";

/** Feed'siz yayınlı MSC'lerin fiyat/stoğunu tüm kanallarına (site + pazaryeri) basar.
 *  Worker'dan çağrılır → RELATIVE import (tsx "@/" alias'ını çözmez). */
export async function runManualSync(tenantId: string): Promise<{ products: number; updated: number; failed: number }> {
  const ids = await listFeedlessPublishedMscIds(tenantId);
  if (ids.length === 0) return { products: 0, updated: 0, failed: 0 };
  return syncManyPublished(tenantId, ids, "manual");
}
