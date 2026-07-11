"use server";
import { listActiveSessions, type ActiveSessionRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function fetchActiveSessions(minutes: number): Promise<ActiveSessionRow[]> {
  await requirePlatformAdmin();
  return listActiveSessions(Math.min(Math.max(minutes, 1), 24 * 60));
}
