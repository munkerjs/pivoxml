// Sevkiyat orkestrasyonu: sipariş → seçili kargo firması adaptörü → gönderi + etiket kaydı → sipariş durumu.
import {
  getOrderWithItems, getCarrierForShipping, createOrderShipment, setOrderCargoInfo, setOrderPoolStatus,
  getChannelCredentials,
} from "@velocity/db";
import { getCarrierAdapter } from "./registry";
import { wooRequest } from "@/lib/woo/client";
import type { ShipInput } from "./types";

export interface ShipOrderOpts { desi?: number; trackingNo?: string }
export interface ShipOrderResult { ok: boolean; shipmentId?: string; trackingNo?: string; wooSynced?: boolean; error?: string }

/** Kargolamayı KAYNAK kanala geri-yaz: WooCommerce siparişini "Kargoya Verildi" (vst-shipped) yap + takip no
 *  meta'sını yaz (eklenti VST_Order_Statuses bunu müşteri sipariş detayında + e-postada gösterir). Best-effort;
 *  başarısızlık yerel kargo kaydını BOZMAZ (pivoxml havuzu zaten güncellendi). Woo dışı kaynaklarda atlanır. */
async function writeShippedBackToWoo(tenantId: string, source: string, channelId: string | null, externalOrderNo: string, carrierName: string, trackingNo?: string | null, trackingUrl?: string | null): Promise<boolean> {
  if (source !== "woocommerce" || !channelId) return false;
  try {
    const cred = await getChannelCredentials(tenantId, channelId);
    if (!cred || cred.type !== "woocommerce" || cred.authMethod !== "app_password") return false;
    const meta: { key: string; value: string }[] = [
      { key: "_vst_tracking_number", value: trackingNo ?? "" },
      { key: "_vst_tracking_carrier", value: carrierName },
    ];
    // Takip URL şablonu tanımlıysa müşteri sipariş detayında TIKLANABİLİR link olur (eklenti gösterir).
    if (trackingUrl) meta.push({ key: "_vst_tracking_url", value: trackingUrl });
    const r = await wooRequest(cred, `/orders/${externalOrderNo}`, {
      method: "PUT",
      body: JSON.stringify({ status: "vst-shipped", meta_data: meta }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Firmanın takip URL şablonundan ({tracking}) gerçek takip URL'ini üret. Şablon yoksa "" döner. */
function buildTrackingUrl(template: string | undefined, trackingNo: string | null | undefined): string {
  const t = (template ?? "").trim();
  const no = (trackingNo ?? "").trim();
  if (!t || !no) return "";
  return t.includes("{tracking}") ? t.replace(/\{tracking\}/g, encodeURIComponent(no)) : t + encodeURIComponent(no);
}

/** Bir siparişi seçili firmaya kargolar. Sonuç: order_shipments kaydı + sipariş cargo/durum güncellenir. */
export async function shipOrder(tenantId: string, orderId: string, carrierId: string, opts: ShipOrderOpts = {}): Promise<ShipOrderResult> {
  const order = await getOrderWithItems(tenantId, orderId);
  if (!order) return { ok: false, error: "Sipariş bulunamadı." };
  const carrier = await getCarrierForShipping(tenantId, carrierId);
  if (!carrier) return { ok: false, error: "Kargo firması bulunamadı." };

  const adapter = getCarrierAdapter(carrier.providerType);
  const itemCount = order.items.reduce((s, it) => s + (it.quantity || 0), 0) || order.items.length;
  const input: ShipInput = {
    orderNo: order.orderNumber ?? order.externalOrderNo,
    recipient: { name: order.customerName ?? "—", phone: order.customerPhone, address: order.shippingAddress ?? "", city: null, district: null },
    desi: opts.desi ?? 1,
    itemCount,
    note: opts.trackingNo ? `TRK:${opts.trackingNo}` : order.note,
  };

  try {
    const res = await adapter.createShipment(carrier.credentials, carrier.senderInfo, input, carrier.testMode);
    const { id } = await createOrderShipment(tenantId, {
      orderId, carrierId, providerType: carrier.providerType,
      trackingNo: res.trackingNo, barcode: res.barcode, labelFormat: res.labelFormat, labelData: res.labelData,
      status: "created", rawResponse: res.raw ?? null,
    });
    await setOrderCargoInfo(tenantId, orderId, carrier.name, res.trackingNo);
    await setOrderPoolStatus(tenantId, [orderId], "shipped", "shipped");
    // KAYNAK kanala geri-yaz (Woo: durum "Kargoya Verildi" + takip no + takip URL) → müşteri de görür, tam entegre.
    const trackingUrl = buildTrackingUrl(carrier.trackingUrlTemplate, res.trackingNo);
    const wooSynced = await writeShippedBackToWoo(tenantId, order.source, order.channelId, order.externalOrderNo, carrier.name, res.trackingNo, trackingUrl);
    return { ok: true, shipmentId: id, trackingNo: res.trackingNo, wooSynced };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
