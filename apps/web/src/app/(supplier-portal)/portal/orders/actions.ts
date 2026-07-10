"use server";
// Dükkân paneli sipariş action'ları — currentSupplier() scope'lu.
import { currentSupplier } from "@/lib/tenant";
import { listShopOrders, approveShopOrder, rejectShopOrder, shipShopOrder, type SupplierOrderRow } from "@velocity/db";

export async function myShopOrders(page: number, pageSize: number, status?: string): Promise<{ rows: SupplierOrderRow[]; total: number }> {
  const s = await currentSupplier();
  if (!s) return { rows: [], total: 0 };
  return listShopOrders(s.tenantId, s.supplierId, page, pageSize, status || undefined);
}

export async function approveOrder(id: string): Promise<{ ok: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  try { await approveShopOrder(s.tenantId, s.supplierId, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function rejectOrder(id: string, note?: string): Promise<{ ok: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  try { await rejectShopOrder(s.tenantId, s.supplierId, id, note); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function shipOrder(id: string, trackingNumber: string, cargoProvider?: string): Promise<{ ok: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  if (!trackingNumber.trim()) return { ok: false, error: "Kargo takip no gerekli." };
  try { await shipShopOrder(s.tenantId, s.supplierId, id, trackingNumber.trim(), cargoProvider); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
