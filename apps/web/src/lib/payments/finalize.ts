// Ödeme sonucunu siparişe işler + başarılıysa aboneliği aktive eder. İDEMPOTENT:
// aynı sipariş için ikinci kez gelen bildirim (PayTR tekrar denemesi vb.) durumu bozamaz.
import { getDb, getOrder, updateOrderStatus, activateSubscription, upgradeSubscriptionPackage } from "@velocity/db";
import type { VerifyResult } from "./types";

export async function finalizeOrder(orderId: string, v: VerifyResult): Promise<{ ok: boolean; already?: boolean }> {
  const order = await getOrder(orderId, getDb());
  if (!order) return { ok: false };
  if (order.status === "success") return { ok: true, already: true }; // zaten işlendi
  if (v.status === "success") {
    await updateOrderStatus(orderId, { status: "success", providerRef: v.providerRef, raw: order.raw }, getDb());
    if (order.subscriptionId) {
      await activateSubscription(order.subscriptionId, getDb()); // yeni abonelik / yenileme: dönem şimdi başlar
    } else {
      // Yükseltme siparişi: mevcut aboneliğin paketi değişir, dönem sonu AYNI kalır.
      const meta = order.raw as { type?: string; subscriptionId?: string; newPackageId?: string } | null;
      if (meta?.type === "upgrade" && meta.subscriptionId && meta.newPackageId) {
        await upgradeSubscriptionPackage(meta.subscriptionId, meta.newPackageId, getDb());
      }
    }
    return { ok: true };
  }
  await updateOrderStatus(orderId, { status: "failed", errorCode: v.errorCode, errorMessage: v.errorMessage, providerRef: v.providerRef }, getDb());
  return { ok: true };
}
