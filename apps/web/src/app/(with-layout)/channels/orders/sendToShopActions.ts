"use server";
// Sipariş kalemini bir dükkâna manuel iletme (Faz 2 tetik). Tenant-scope.
import { currentTenantId } from "@/lib/tenant";
import { findShopsForBarcode, createSupplierOrder, getSupplierUserId, createNotification, type ShopForBarcode, type SupplierOrderInput } from "@velocity/db";
import { mailShopOrder } from "@/lib/portalMail";

export async function matchLineShops(barcode: string, sku?: string): Promise<ShopForBarcode[]> {
  const t = await currentTenantId();
  if (!t || (!barcode?.trim() && !sku?.trim())) return [];
  return findShopsForBarcode(t, (barcode ?? "").trim(), (sku ?? "").trim() || undefined);
}

export async function sendLineToShop(input: SupplierOrderInput): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum bulunamadı." };
  if (!input.supplierId || !input.productName || !input.externalOrderNo) return { ok: false, error: "Eksik sipariş bilgisi." };
  try {
    await createSupplierOrder(t, input);
    // Bildirim + e-posta best-effort — başarısız olsa da sipariş oluşur.
    try {
      const uid = await getSupplierUserId(t, input.supplierId);
      if (uid) await createNotification(t, {
        userId: uid, title: "Yeni sipariş bekliyor",
        body: `${input.productName} × ${input.quantity} — panelden onaylayın.`,
        level: "info", link: "/portal/orders",
      });
    } catch { /* yut */ }
    await mailShopOrder(t, input.supplierId, { externalOrderNo: input.externalOrderNo, productName: input.productName, quantity: input.quantity }, "new");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
