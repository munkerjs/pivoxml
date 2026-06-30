"use server";
import { listFeedRunEvents, type FeedRunEventRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchRunEvents(_feedId: string, runId: string): Promise<FeedRunEventRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listFeedRunEvents(tid, runId);
}
