// Sipariş otomasyon motoru (worker-güvenli): yeni siparişler için aktif kuralları değerlendirir
// ve aksiyonları (bildirim / otomatik dükkâna gönder) çalıştırır. Hem webhook hem cron çağırır.
// DİKKAT: worker tsx "@/" alias'ını çözmez → yalnız relative + @velocity/db import kullan.
import {
  listActiveAutomations, markAutomationFired, createNotification,
  findShopsForBarcode, createSupplierOrder, getSupplierUserId,
  type OrderUpsertInput, type AutomationAction,
} from "@velocity/db";
import { evalAutomation, type AutomationSubject } from "./automation-catalog";

const SRC_LABEL: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const money = (v: number | null) => `₺${(v ?? 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface AutomationEntry { orderId: string; upsert: OrderUpsertInput }

function toSubject(u: OrderUpsertInput, shopMatch: boolean): AutomationSubject {
  const total = u.totalAmount;
  const profit = u.profitTotal;
  const margin = profit != null && total ? (profit / total) * 100 : null;
  return {
    source: u.source, status: u.normalizedStatus, total, profit, commission: u.commissionTotal,
    margin, itemCount: u.items.length, customer: u.customerName, email: u.customerEmail,
    channelId: u.channelId, shopMatch,
  };
}

/** Bildirim şablonundaki yer tutucuları doldurur: {no} {total} {profit} {commission} {source} {status} {customer}. */
function render(tpl: string, u: OrderUpsertInput): string {
  return tpl
    .replace(/\{no\}/g, u.orderNumber ?? u.externalOrderNo)
    .replace(/\{total\}/g, money(u.totalAmount))
    .replace(/\{profit\}/g, money(u.profitTotal))
    .replace(/\{commission\}/g, money(u.commissionTotal))
    .replace(/\{source\}/g, SRC_LABEL[u.source] ?? u.source)
    .replace(/\{status\}/g, u.normalizedStatus)
    .replace(/\{customer\}/g, u.customerName ?? "—");
}

/** Otomatik dükkâna gönder: eşleşen her kalemi ilk uygun dükkâna sipariş olarak iletir (best-effort). */
async function forwardToShop(tenantId: string, u: OrderUpsertInput): Promise<void> {
  for (const it of u.items) {
    const bc = (it.barcode ?? "").trim();
    const sku = (it.sku ?? "").trim();
    if (!bc && !sku) continue;
    const shops = await findShopsForBarcode(tenantId, bc, sku || undefined);
    const shop = shops[0];
    if (!shop) continue;
    try {
      await createSupplierOrder(tenantId, {
        supplierId: shop.supplierId, channelId: u.channelId, externalOrderNo: u.externalOrderNo,
        customerName: u.customerName, productName: it.productName ?? "Ürün", barcode: it.barcode, sku: it.sku,
        quantity: it.quantity, unitPrice: it.unitPrice != null ? String(it.unitPrice) : null,
        mscId: it.mscId, fulfillmentMode: shop.fulfillmentMode,
      });
      const uid = await getSupplierUserId(tenantId, shop.supplierId);
      if (uid) await createNotification(tenantId, {
        userId: uid, title: "Yeni sipariş bekliyor",
        body: `${it.productName ?? "Ürün"} × ${it.quantity} — panelden onaylayın.`,
        level: "info", link: "/portal/orders",
      });
    } catch { /* tek kalem hatası diğerlerini durdurmasın */ }
  }
}

async function runAction(tenantId: string, action: AutomationAction, u: OrderUpsertInput, ruleName: string): Promise<void> {
  if (action.type === "notify") {
    const title = (action.title && action.title.trim()) ? render(action.title, u) : `Otomasyon: ${ruleName}`;
    const body = (action.body && action.body.trim()) ? render(action.body, u) : `#${u.orderNumber ?? u.externalOrderNo} · ${money(u.totalAmount)}`;
    await createNotification(tenantId, {
      userId: null, level: action.level ?? "warning", source: "system", link: "/channels/orders", title, body,
    });
  } else if (action.type === "forward_to_shop") {
    await forwardToShop(tenantId, u);
  }
}

/**
 * Yeni siparişler için aktif otomasyonları değerlendirir ve eşleşenlerin aksiyonlarını çalıştırır.
 * shopMatch yalnız gerekiyorsa (kural alanı veya forward_to_shop aksiyonu) hesaplanır.
 */
export async function runAutomationsForNewOrders(tenantId: string, entries: AutomationEntry[]): Promise<void> {
  if (!entries.length) return;
  let automations;
  try { automations = await listActiveAutomations(tenantId); } catch { return; }
  if (!automations.length) return;

  const needsShopMatch = automations.some(
    (a) => a.conditions.some((c) => c.field === "shopMatch") || a.actions.some((ac) => ac.type === "forward_to_shop"),
  );

  const fired = new Set<string>();
  for (const { upsert } of entries) {
    let shopMatch = false;
    if (needsShopMatch) {
      for (const it of upsert.items) {
        const bc = (it.barcode ?? "").trim(); const sku = (it.sku ?? "").trim();
        if (!bc && !sku) continue;
        const shops = await findShopsForBarcode(tenantId, bc, sku || undefined);
        if (shops.length) { shopMatch = true; break; }
      }
    }
    const subject = toSubject(upsert, shopMatch);
    for (const a of automations) {
      if (!evalAutomation(a.conditions, a.logic, subject)) continue;
      for (const action of a.actions) {
        try { await runAction(tenantId, action, upsert, a.name); } catch { /* aksiyon hatası akışı bozmasın */ }
      }
      fired.add(a.id);
    }
  }
  try { await markAutomationFired(tenantId, [...fired]); } catch { /* sayaç best-effort */ }
}
