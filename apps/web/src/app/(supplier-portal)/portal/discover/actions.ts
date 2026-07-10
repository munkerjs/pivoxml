"use server";
// Keşfet: dükkânlar-arası pazar. currentSupplier scope; kaynak dükkân gizli.
import { currentSupplier, currentUserId } from "@/lib/tenant";
import {
  listDiscoverProducts, placeDiscoverOrder, listMyDiscoverPurchases, getSupplierUserId, createNotification,
  type DiscoverProductRow, type SupplierOrderRow,
} from "@velocity/db";
import { mailShopOrder } from "@/lib/portalMail";

export async function discoverList(page: number, pageSize: number, opts?: { search?: string; category?: string }): Promise<{ rows: DiscoverProductRow[]; total: number }> {
  const s = await currentSupplier();
  if (!s) return { rows: [], total: 0 };
  return listDiscoverProducts(s.tenantId, s.supplierId, page, pageSize, opts);
}

export async function placeOrder(kind: "shop" | "catalog", productId: string, quantity: number): Promise<{ ok: boolean; error?: string }> {
  const s = await currentSupplier();
  if (!s) return { ok: false, error: "Oturum bulunamadı." };
  const r = await placeDiscoverOrder(s.tenantId, s.supplierId, kind, productId, quantity);
  if (!r.ok) return { ok: false, error: r.error };
  // Kaynak dükkâna (varsa) bildirim + e-posta; katalog ise tenant geneli bildirim; alıcıya bildirim (best-effort).
  try {
    if (r.sourceSupplierId) {
      const uid = await getSupplierUserId(s.tenantId, r.sourceSupplierId);
      if (uid) await createNotification(s.tenantId, { userId: uid, title: "Yeni sipariş bekliyor", body: `${r.productName} × ${r.quantity} — panelden onaylayın.`, level: "info", link: "/portal/orders" });
      await mailShopOrder(s.tenantId, r.sourceSupplierId, { externalOrderNo: "Keşfet", productName: r.productName ?? "", quantity: r.quantity ?? 1 }, "new");
    } else {
      await createNotification(s.tenantId, { userId: null, title: "Keşfet katalog siparişi", body: `${r.productName} × ${r.quantity} — hazırlanmayı bekliyor.`, level: "info", link: "/suppliers/shop-orders" });
    }
    const buyerUid = await currentUserId();
    if (buyerUid) await createNotification(s.tenantId, { userId: buyerUid, title: "Keşfet siparişiniz alındı", body: `${r.productName} × ${r.quantity} sipariş edildi.`, level: "success", link: "/portal/discover" });
  } catch { /* yut */ }
  return { ok: true };
}

export async function myPurchases(page: number, pageSize: number): Promise<{ rows: SupplierOrderRow[]; total: number }> {
  const s = await currentSupplier();
  if (!s) return { rows: [], total: 0 };
  return listMyDiscoverPurchases(s.tenantId, s.supplierId, page, pageSize);
}
