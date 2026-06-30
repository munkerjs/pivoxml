"use server";
import { listFeedsPage, deleteFeeds as dbDelete, type FeedListRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchFeedsPage(q: DataGridQuery): Promise<{ rows: FeedListRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listFeedsPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}

export async function deleteFeeds(ids: string[]): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await dbDelete(tid, ids);
}
