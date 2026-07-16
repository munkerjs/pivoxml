"use server";
import { feedResourceUsageByTenant, feedResourceUsageByFeed, type ResourceUsageRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export interface UsageResult { tenants: ResourceUsageRow[]; feeds: ResourceUsageRow[]; from: string; to: string }

/** days: kaç günlük pencere. feed_runs 14 gün sonra silindiği için üst sınır 14'tür. */
export async function fetchResourceUsage(days = 14): Promise<UsageResult> {
  await requirePlatformAdmin();
  const d = Math.min(14, Math.max(1, Math.trunc(days)));
  const to = new Date();
  const from = new Date(to.getTime() - d * 24 * 60 * 60 * 1000);
  const [tenants, feeds] = await Promise.all([
    feedResourceUsageByTenant({ from, to }),
    feedResourceUsageByFeed({ from, to }),
  ]);
  return { tenants, feeds, from: from.toISOString(), to: to.toISOString() };
}
