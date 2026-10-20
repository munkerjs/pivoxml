"use server";
import { listAllFeedProductsPage, listPoolCategoryCounts, listChannelSyncFeed, listPendingSyncQueue, type PendingSyncQueueRow, type PoolProductRow, type PoolProductFilters, type ProductView, type ChannelSyncFeedRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

/** "Güncelleme Sırası": tüm kanallara yapılan son gönderimler (canlı akış). */
/** "Güncelleme Sırası": site senkronu bekleyen yayınlar (tahmini sıra bilgisiyle UI hesaplar). */
export async function fetchPendingSyncQueue(feedId?: string, channelId?: string): Promise<PendingSyncQueueRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPendingSyncQueue(tid, { limit: 200, feedId, channelId });
}

export interface SyncFeedFilters { action?: string; note?: string; priceMin?: number; priceMax?: number; channelId?: string }
export async function fetchChannelSyncFeed(q: DataGridQuery, feedId?: string, extra?: SyncFeedFilters): Promise<{ rows: ChannelSyncFeedRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listChannelSyncFeed(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize,
    filter: { search: q.globalFilter || undefined, feedId, channelId: extra?.channelId, action: extra?.action, note: extra?.note, priceMin: extra?.priceMin, priceMax: extra?.priceMax },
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

/** Filtre panelindeki kategori ağacı (havuz ya da tek feed — feedId filtresiyle): süzgece uyan ürünlerin kategori metinleri + adetleri. */
export async function fetchPoolCategoryCounts(filters: PoolProductFilters, view?: ProductView): Promise<{ category: string; count: number }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPoolCategoryCounts(tid, view ?? "all", filters ?? {});
}
