"use server";
import { listAllFeedProductsPage, listChannelSyncFeed, listPendingSyncQueue, listPublishedMscIds, type PendingSyncQueueRow, type PoolProductRow, type PoolProductFilters, type ProductView, type ChannelSyncFeedRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueManualSync } from "@/lib/manualSync/queue";
import type { DataGridQuery } from "@/components/Common/DataGrid";

/** Yayındaki TÜM ürünleri (feed + feed'siz) sitelere ZORLA yeniden gönderir — last_synced'e BAKMADAN,
 *  değişmese bile. Fiyat/stok emin olma + toplu düzeltme için. Arka planda worker işler; tenant başına tek iş
 *  (üst üste basılırsa çalışan devam eder, yenisi eklenmez). */
export async function forceSyncAllPublished(): Promise<{ ok: boolean; count?: number; alreadyRunning?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = await listPublishedMscIds(tid);
  if (ids.length === 0) return { ok: true, count: 0 };
  const r = await enqueueManualSync({ tenantId: tid, trigger: "manual", scope: "all" });
  return { ok: true, count: ids.length, alreadyRunning: !r.queued };
}

/** "Güncelleme Sırası": tüm kanallara yapılan son gönderimler (canlı akış). */
/** "Güncelleme Sırası": site senkronu bekleyen yayınlar (tahmini sıra bilgisiyle UI hesaplar). */
export async function fetchPendingSyncQueue(feedId?: string): Promise<PendingSyncQueueRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPendingSyncQueue(tid, { limit: 200, feedId });
}

export interface SyncFeedFilters { action?: string; note?: string; priceMin?: number; priceMax?: number }
export async function fetchChannelSyncFeed(q: DataGridQuery, feedId?: string, extra?: SyncFeedFilters): Promise<{ rows: ChannelSyncFeedRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listChannelSyncFeed(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize,
    filter: { search: q.globalFilter || undefined, feedId, action: extra?.action, note: extra?.note, priceMin: extra?.priceMin, priceMax: extra?.priceMax },
  });
}

export async function fetchPoolProductsPage(
  q: DataGridQuery, filters?: PoolProductFilters, view?: ProductView,
): Promise<{ rows: PoolProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listAllFeedProductsPage(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
    filters, view: view ?? "all",
  });
}
