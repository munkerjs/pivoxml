import { listFeedlessPublishedMscIds, listPublishedMscIds, listChannelPublishedMscIds } from "@velocity/db";
import { syncManyPublished } from "../msc/publishCore";
import { writeForceSyncProgress } from "./progress";

/** Yayınlı MSC'lerin fiyat/stoğunu tüm kanallarına (site + pazaryeri) basar.
 *  channelId verilirse: YALNIZ o kanala yayınlanmış ürünler (site detayı "Tüm Yayınları Yeniden Gönder")
 *    + CANLI ilerleme Redis'e yazılır (site detayı panel bunu okur).
 *  scope="feedless" (varsayılan): yalnız feed'siz ürünler (periyodik cron).
 *  scope="all": tüm yayınlar (fiyat kuralı değişince yeniden fiyatlandırma).
 *  Worker'dan çağrılır → RELATIVE import (tsx "@/" alias'ını çözmez). */
export async function runManualSync(tenantId: string, scope: "feedless" | "all" = "feedless", channelId?: string): Promise<{ products: number; updated: number; failed: number }> {
  // Kanal force-sync: kendi ürün çekimi + CANLI ilerleme (site detayı panel Redis'ten okur).
  // HATA olsa bile terminal durum yazılır → panel sonsuz "çalışıyor" spinner'ında kalmaz (1sa TTL beklemez).
  if (channelId) {
    const startedAt = Date.now();
    try {
      const ids = await listChannelPublishedMscIds(tenantId, channelId);
      const total = ids.length;
      if (total === 0) {
        await writeForceSyncProgress(tenantId, channelId, { state: "done", total: 0, processed: 0, sent: 0, changed: 0, failed: 0, startedAt, finishedAt: Date.now(), current: null });
        return { products: 0, updated: 0, failed: 0 };
      }
      await writeForceSyncProgress(tenantId, channelId, { state: "running", total, processed: 0, sent: 0, changed: 0, failed: 0, startedAt, finishedAt: null, current: null });
      let lastWrite = 0;
      const res = await syncManyPublished(tenantId, ids, "manual", async (p) => {
        const now = Date.now();
        if (now - lastWrite < 750) return; // Redis yazımını kısıtla; son durum döngü sonrası kesin yazılır
        lastWrite = now;
        await writeForceSyncProgress(tenantId, channelId, { state: "running", total: p.total, processed: p.done, sent: p.updated, changed: p.changed, failed: p.failed, startedAt, finishedAt: null, current: p.currentName });
      }, channelId);
      await writeForceSyncProgress(tenantId, channelId, { state: "done", total, processed: total, sent: res.updated, changed: res.changed, failed: res.failed, startedAt, finishedAt: Date.now(), current: null });
      return { products: res.products, updated: res.updated, failed: res.failed };
    } catch (e) {
      // Ürün listesi çekimi vb. döngü ÖNCESİ hata: paneli "error" terminaline al (spinner takılı kalmasın), sonra fırlat.
      await writeForceSyncProgress(tenantId, channelId, { state: "error", total: 0, processed: 0, sent: 0, changed: 0, failed: 0, startedAt, finishedAt: Date.now(), current: null }).catch(() => {});
      throw e;
    }
  }

  // Feed'siz / scope=all (periyodik cron) — ilerleme paneli yok.
  const ids = scope === "all" ? await listPublishedMscIds(tenantId) : await listFeedlessPublishedMscIds(tenantId);
  if (ids.length === 0) return { products: 0, updated: 0, failed: 0 };
  return syncManyPublished(tenantId, ids, "manual");
}
