"use server";
import { listMscOrders, type MscOrderLine, type MscOrderSummary } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

/** Ürün detayı > Siparişler: bu ürünün geçtiği siparişler + özet (tarih aralığı İstanbul günüyle). */
export async function getMscOrders(mscId: string, from?: string, to?: string): Promise<{ lines: MscOrderLine[]; summary: MscOrderSummary } | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return listMscOrders(tid, mscId, { from, to });
}
