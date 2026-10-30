"use server";
import { listCompatForCard } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function fetchCardCompat(mscId: string) {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCompatForCard(tid, mscId);
}
