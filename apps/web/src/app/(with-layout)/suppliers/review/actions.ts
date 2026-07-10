"use server";
// Tenant: dükkânlardan gelen, katalogla eşleşmeyen ürünlerin inceleme kuyruğu.
import { currentTenantId } from "@/lib/tenant";
import { listReviewQueue, approveSupplierProduct, rejectSupplierProduct, type SupplierProductRow } from "@velocity/db";

export type ReviewRow = SupplierProductRow & { shopName: string };

export async function reviewQueueAction(page: number, pageSize: number): Promise<{ rows: ReviewRow[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listReviewQueue(t, page, pageSize);
}

export async function approveAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await approveSupplierProduct(t, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function rejectAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await rejectSupplierProduct(t, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function bulkReviewAction(ids: string[], op: "approve" | "reject"): Promise<{ ok: boolean; done: number; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, done: 0, error: "Oturum bulunamadı." };
  let done = 0;
  try {
    for (const id of ids) {
      if (op === "approve") await approveSupplierProduct(t, id); else await rejectSupplierProduct(t, id);
      done++;
    }
    return { ok: true, done };
  } catch (e) { return { ok: false, done, error: (e as Error).message }; }
}
