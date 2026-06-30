"use server";
import { currentTenantId } from "@/lib/tenant";
import { enqueueFeedRun } from "@/lib/feeds/queue";

export interface RunResult { ok: boolean; error?: string }

/** Feed çalıştırmasını kuyruğa atar (worker işler). İlerleme feed_runs'tan poll edilir. */
export async function runFeedNow(feedId: string): Promise<RunResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  await enqueueFeedRun({ tenantId: tid, feedId, trigger: "manual" });
  return { ok: true };
}
