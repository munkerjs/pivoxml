"use server";
import { listAllFeedProductsPage, listChannelSyncFeed, type PoolProductRow, type PoolProductFilters, type ProductView, type ChannelSyncFeedRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

/** "Güncelleme Sırası": tüm kanallara yapılan son gönderimler (canlı akış). */
export async function fetchChannelSyncFeed(q: DataGridQuery): Promise<{ rows: ChannelSyncFeedRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listChannelSyncFeed(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize,
    filter: { search: q.globalFilter || undefined },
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
