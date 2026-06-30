"use server";
import { tenantHasModule, getLatestFeedRun, type FeedRunRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueFeedRun } from "@/lib/feeds/queue";

export async function enqueueRun(feedId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!(await tenantHasModule(tid, "manual_trigger"))) return { ok: false, error: "Paketinizde bu özellik yok." };
  await enqueueFeedRun({ tenantId: tid, feedId, trigger: "manual" });
  return { ok: true };
}

export interface RunStatus {
  status: string; processed: number; totalBytes: number; lastRef: string | null;
  inserted: number; updated: number; skipped: number; errorMessage: string | null; startedAt: string | null;
}

export async function getRunStatus(feedId: string): Promise<RunStatus | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const r: FeedRunRow | null = await getLatestFeedRun(tid, feedId);
  if (!r) return null;
  return {
    status: r.status, processed: r.processedCount, totalBytes: r.totalBytes, lastRef: r.lastRef,
    inserted: r.insertedCount, updated: r.updatedCount, skipped: r.skippedCount, errorMessage: r.errorMessage,
    startedAt: r.startedAt ? new Date(r.startedAt).toISOString() : null,
  };
}
