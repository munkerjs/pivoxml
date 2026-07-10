"use server";
// Tenant: dükkânlara gönderilen siparişlerin takibi + iptal + (red sonrası) yeniden gönderme.
import { currentTenantId } from "@/lib/tenant";
import {
  listSupplierOrdersForTenant, cancelSupplierOrder, findShopsForBarcode, createSupplierOrder,
  getSupplierUserId, createNotification, type SupplierOrderRow, type ShopForBarcode,
} from "@velocity/db";
import { mailShopOrder } from "@/lib/portalMail";

export type TenantShopOrder = SupplierOrderRow & { shopName: string };

export async function tenantShopOrders(page: number, pageSize: number, status?: string): Promise<{ rows: TenantShopOrder[]; total: number }> {
  const t = await currentTenantId();
  if (!t) return { rows: [], total: 0 };
  return listSupplierOrdersForTenant(t, page, pageSize, status || undefined);
}

/** Bekleyen bir siparişi dükkâna yeniden hatırlatır: bildirim + e-posta. */
export async function remindOrderAction(o: TenantShopOrder): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (!o.supplierId) return { ok: false, error: "Bu sipariş kendi katalog ürününüz — hatırlatma göndermeye gerek yok." };
  const supplierId = o.supplierId;
  try {
    const uid = await getSupplierUserId(t, supplierId);
    if (uid) await createNotification(t, { userId: uid, title: "Sipariş hatırlatması", body: `${o.productName} × ${o.quantity} — onayınız bekleniyor.`, level: "warning", link: "/portal/orders" });
    await mailShopOrder(t, supplierId, { externalOrderNo: o.externalOrderNo, productName: o.productName, quantity: o.quantity }, "reminder");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function cancelOrderAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  try { await cancelSupplierOrder(t, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function resendShops(barcode: string): Promise<ShopForBarcode[]> {
  const t = await currentTenantId();
  if (!t || !barcode?.trim()) return [];
  return findShopsForBarcode(t, barcode.trim());
}

/** Reddedilen bir siparişi başka bir dükkâna (aynı snapshot ile) yeniden gönderir. */
export async function resendOrder(src: TenantShopOrder, targetSupplierId: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (!targetSupplierId) return { ok: false, error: "Dükkân seçin." };
  const shop = (await findShopsForBarcode(t, src.barcode ?? "")).find((s) => s.supplierId === targetSupplierId);
  try {
    await createSupplierOrder(t, {
      supplierId: targetSupplierId, channelId: src.channelId, externalOrderNo: src.externalOrderNo,
      customerName: src.customerName, productName: src.productName, barcode: src.barcode, sku: src.sku,
      quantity: src.quantity, unitPrice: src.unitPrice, mscId: src.mscId,
      fulfillmentMode: shop?.fulfillmentMode ?? "pickup",
    });
    try {
      const uid = await getSupplierUserId(t, targetSupplierId);
      if (uid) await createNotification(t, { userId: uid, title: "Yeni sipariş bekliyor", body: `${src.productName} × ${src.quantity} — panelden onaylayın.`, level: "info", link: "/portal/orders" });
    } catch { /* yut */ }
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
