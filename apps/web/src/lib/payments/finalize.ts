// Ödeme sonucunu siparişe işler + başarılıysa aboneliği aktive eder. İDEMPOTENT:
// aynı sipariş için ikinci kez gelen bildirim (PayTR tekrar denemesi vb.) durumu bozamaz.
import { getDb, getOrder, updateOrderStatus, activateSubscription, upgradeSubscriptionPackage, getPackage, priceForCycle, convertUsdToTry, schema } from "@velocity/db";
import { eq } from "drizzle-orm";
import type { VerifyResult } from "./types";
import { sendTemplateMail } from "@/lib/mail-send";

/** Başarılı ödeme sonrası bilgilendirme maili (best-effort — akışı asla bozmaz). */
async function notifyPaymentSuccess(order: { userId: string; subscriptionId: string | null; amountTry?: unknown }): Promise<void> {
  try {
    const db = getDb();
    const user = await db.query.users.findFirst({ where: eq(schema.users.id, order.userId) });
    if (!user?.email) return;
    let paket = "—", donemSonu = "—";
    if (order.subscriptionId) {
      const [row] = await db.select({ name: schema.packages.name, end: schema.subscriptions.currentPeriodEnd })
        .from(schema.subscriptions)
        .innerJoin(schema.packages, eq(schema.packages.id, schema.subscriptions.packageId))
        .where(eq(schema.subscriptions.id, order.subscriptionId));
      if (row) { paket = row.name; donemSonu = row.end ? new Date(row.end).toLocaleDateString("tr-TR") : "—"; }
    }
    const base = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "";
    await sendTemplateMail("payment_success", user.email, {
      ad: user.name ?? user.email,
      paket,
      tutar: order.amountTry != null ? Number(order.amountTry).toLocaleString("tr-TR") : "—",
      donemSonu,
      panelLink: `${base}/dashboard`,
    });
  } catch { /* mail hatası ödemeyi bozamaz */ }
}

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
        // Sipariş tutarı FARK ödemesidir (yeni tam fiyat DEĞİL); aboneliğe yeni paketin TAM döngü fiyatını
        // yaz — yoksa MRR + admin detayı eski paketin fiyatını göstermeye devam eder (L64).
        const upSub = await getDb().query.subscriptions.findFirst({ where: eq(schema.subscriptions.id, meta.subscriptionId) });
        const next = await getPackage(meta.newPackageId, getDb());
        let newUsd: string | undefined, newTry: string | undefined;
        if (upSub && next) {
          const usd = priceForCycle(next, upSub.billingCycle).effectiveTotalUsd;
          newUsd = usd.toFixed(2);
          newTry = convertUsdToTry(usd, Number(order.fxRate)).toFixed(2);
        }
        await upgradeSubscriptionPackage(meta.subscriptionId, meta.newPackageId, getDb(), newUsd, newTry);
      }
    }
    void notifyPaymentSuccess(order as unknown as { userId: string; subscriptionId: string | null; amountTry?: unknown });
    return { ok: true };
  }
  await updateOrderStatus(orderId, { status: "failed", errorCode: v.errorCode, errorMessage: v.errorMessage, providerRef: v.providerRef }, getDb());
  return { ok: true };
}
