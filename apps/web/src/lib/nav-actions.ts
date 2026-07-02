"use server";
import { listMasterStockCardsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

/** İşlem Bekleyenler (yayında olmayan) ürün sayısı — menü rozeti için. */
export async function getPendingMscCount(): Promise<number> {
  const tid = await currentTenantId();
  if (!tid) return 0;
  return (await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "no" } })).total;
}
