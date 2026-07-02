"use server";
import { listMscSources, removeMscSource, setPrimarySource, setMscStrategies, type MscSourceRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getMscSources(mscId: string): Promise<MscSourceRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listMscSources(tid, mscId);
}
export async function removeSource(mscId: string, sourceId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await removeMscSource(tid, mscId, sourceId);
  return { ok: true };
}
export async function makePrimarySource(mscId: string, sourceId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setPrimarySource(tid, mscId, sourceId);
  return { ok: true };
}
export async function saveStrategies(mscId: string, priceStrategy: "cheapest" | "primary" | "manual", stockStrategy: "sum" | "price_source" | "max"): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setMscStrategies(tid, mscId, priceStrategy, stockStrategy);
  return { ok: true };
}
