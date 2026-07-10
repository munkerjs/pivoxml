"use server";
// Tenant: dükkânlara gönderilen siparişlerin takibi + iptal + (red sonrası) yeniden gönderme.
import { currentTenantId } from "@/lib/tenant";
import {
  listSupplierOrdersForTenant, cancelSupplierOrder, findShopsForBarcode, createSupplierOrder,
  getSupplierUserId, createNotification, tenantApproveCatalogOrder, tenantShipCatalogOrder,
  bulkDeliverOrders, listDeliveredOrdersForSummary, getMasterStockCard,
  type SupplierOrderRow, type ShopForBarcode,
} from "@velocity/db";
import { mailShopOrder } from "@/lib/portalMail";
import { mscPricingOf } from "@/lib/msc/publishCore";

export type TenantShopOrder = SupplierOrderRow & { shopName: string; buyerShopName: string | null };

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

/** Katalog (Platform) Keşfet siparişini onaylar — kaynak dükkân yoktur, karşılayan sizsiniz. Alıcı dükkâna bildirim gider. */
export async function approveCatalogOrderAction(o: TenantShopOrder): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (o.supplierId) return { ok: false, error: "Bu sipariş bir dükkâna ait — onayı ilgili dükkân verir." };
  try {
    await tenantApproveCatalogOrder(t, o.id);
    if (o.buyerSupplierId) {
      const uid = await getSupplierUserId(t, o.buyerSupplierId);
      if (uid) await createNotification(t, { userId: uid, title: "Keşfet siparişiniz onaylandı", body: `${o.productName} × ${o.quantity} hazırlanıyor.`, level: "success", link: "/portal/discover" });
    }
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Katalog (Platform) Keşfet siparişini kargolar (takip no + firma + kargo/teslim gideri) — alıcı dükkâna bildirim gider. */
export async function shipCatalogOrderAction(o: TenantShopOrder, trackingNumber: string, cargoProvider?: string, shippingCost?: number | null): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (o.supplierId) return { ok: false, error: "Bu sipariş bir dükkâna ait — kargoyu ilgili dükkân girer." };
  if (!trackingNumber.trim()) return { ok: false, error: "Takip numarası gerekli." };
  try {
    await tenantShipCatalogOrder(t, o.id, trackingNumber.trim(), cargoProvider?.trim() || undefined, shippingCost ?? null);
    if (o.buyerSupplierId) {
      const uid = await getSupplierUserId(t, o.buyerSupplierId);
      if (uid) await createNotification(t, { userId: uid, title: "Keşfet siparişiniz kargolandı", body: `${o.productName} × ${o.quantity} — takip: ${trackingNumber.trim()}`, level: "success", link: "/portal/discover" });
    }
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kargolanan siparişleri toplu "teslim edildi" yapar. Güncellenen adedi döner. */
export async function deliverOrdersAction(ids: string[]): Promise<{ ok: boolean; count?: number; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (!ids.length) return { ok: false, error: "Sipariş seçin." };
  try { const count = await bulkDeliverOrders(t, ids); return { ok: true, count }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export interface DeliveredSummary { count: number; revenue: number; cost: number; shipping: number; profit: number }
/** Teslim edilen siparişlerin özeti: Ciro (satış×adet), Maliyet (MSC net maliyet×adet), Kargo gideri, Kâr = Ciro−Maliyet−Kargo. */
export async function deliveredSummaryAction(): Promise<DeliveredSummary> {
  const t = await currentTenantId();
  const empty = { count: 0, revenue: 0, cost: 0, shipping: 0, profit: 0 };
  if (!t) return empty;
  const rows = await listDeliveredOrdersForSummary(t);
  if (!rows.length) return empty;
  // MSC net maliyetlerini (KDV hariç TRY) tekilleştirip yükle
  const ids = [...new Set(rows.map((r) => r.mscId).filter((x): x is string => !!x))];
  const costMap = new Map<string, number>();
  await Promise.all(ids.map(async (id) => {
    const msc = await getMasterStockCard(t, id);
    if (msc) costMap.set(id, mscPricingOf(msc).netCostTRY);
  }));
  let revenue = 0, cost = 0, shipping = 0;
  for (const r of rows) {
    const qty = r.quantity || 0;
    revenue += (parseFloat(r.unitPrice ?? "0") || 0) * qty;
    shipping += parseFloat(r.shippingCost ?? "0") || 0;
    if (r.mscId && costMap.has(r.mscId)) cost += (costMap.get(r.mscId) as number) * qty;
  }
  return { count: rows.length, revenue, cost, shipping, profit: revenue - cost - shipping };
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
