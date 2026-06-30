"use server";
import { revalidatePath } from "next/cache";
import { currentTenantId } from "@/lib/tenant";
import { runFeedPipeline } from "@/lib/feeds/runEngine";

export interface RunResult { ok: boolean; inserted?: number; updated?: number; skipped?: number; error?: string }

export async function runFeedNow(feedId: string): Promise<RunResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  let summary: { total: number; inserted: number; updated: number; skipped: number } | undefined;
  for await (const ev of runFeedPipeline(tid, feedId, "manual")) {
    if (ev.type === "error") return { ok: false, error: ev.message };
    if (ev.type === "done") summary = ev.summary;
  }
  revalidatePath(`/feeds/${feedId}/products`);
  return { ok: true, inserted: summary?.inserted, updated: summary?.updated, skipped: summary?.skipped };
}
