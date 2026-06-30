"use server";
import { listFeedRunEventsPage, type FeedRunEventRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchRunEventsPage(runId: string, q: DataGridQuery): Promise<{ rows: FeedRunEventRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listFeedRunEventsPage(tid, runId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined });
}
