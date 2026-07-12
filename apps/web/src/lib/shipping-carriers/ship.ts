// Sevkiyat orkestrasyonu: sipariş → seçili kargo firması adaptörü → gönderi + etiket kaydı → sipariş durumu.
import {
  getOrderWithItems, getCarrierForShipping, createOrderShipment, setOrderCargoInfo, setOrderPoolStatus,
} from "@velocity/db";
import { getCarrierAdapter } from "./registry";
import type { ShipInput } from "./types";

export interface ShipOrderOpts { desi?: number; trackingNo?: string }
export interface ShipOrderResult { ok: boolean; shipmentId?: string; trackingNo?: string; error?: string }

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
    return { ok: true, shipmentId: id, trackingNo: res.trackingNo };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
