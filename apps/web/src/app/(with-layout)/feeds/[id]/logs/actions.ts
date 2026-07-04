"use server";
import { listFeedRunEventsPage, listFeedRunsPage, deleteFeedRuns, requestCancelLatestRun, getRunEventFacets, type FeedRunEventRow, type FeedRunRow, type RunEventFilters } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { feedQueue } from "@/lib/feeds/queue";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchRunEventsPage(runId: string, q: DataGridQuery, filters?: RunEventFilters): Promise<{ rows: FeedRunEventRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listFeedRunEventsPage(tid, runId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, filters, sort: q.sorting[0] });
}

export async function fetchRunEventFacets(runId: string): Promise<{ currencies: string[]; stockUnits: string[] }> {
  const tid = await currentTenantId();
  if (!tid) return { currencies: [], stockUnits: [] };
  return getRunEventFacets(tid, runId);
}

export async function fetchRunsPage(feedId: string, q: DataGridQuery): Promise<{ rows: FeedRunRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listFeedRunsPage(tid, feedId, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0] });
}

export async function deleteRuns(ids: string[]): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await deleteFeedRuns(tid, ids);
}

export async function cancelRunFromLogs(feedId: string): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  try { const job = await feedQueue.getJob(`feed-${feedId}`); if (job) await job.remove(); } catch { /* çalışıyor */ }
  await requestCancelLatestRun(tid, feedId);
}
