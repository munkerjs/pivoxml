"use server";
import { listPendingMergeSuggestions, acceptMergeSuggestion, rejectMergeSuggestion, type MergeSuggestionRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getMergeSuggestions(): Promise<MergeSuggestionRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPendingMergeSuggestions(tid);
}
export async function acceptMerge(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return acceptMergeSuggestion(tid, id);
}
export async function rejectMerge(id: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await rejectMergeSuggestion(tid, id);
  return { ok: true };
}
