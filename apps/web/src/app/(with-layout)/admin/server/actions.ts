"use server";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { collectServerStatus, type ServerStatus } from "@/lib/serverStats";

/** Sunucu (host) durumu — yalnız platform admin. */
export async function fetchServerStatus(): Promise<ServerStatus> {
  await requirePlatformAdmin();
  return collectServerStatus();
}
