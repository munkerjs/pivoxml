// Hepsijet adaptörü (REST). NOT: Endpoint/alan adları Hepsijet dokümanı + creds ile KESİNLEŞİR;
// sandbox deneme gönderisiyle doğrulanır. İskelet: createDelivery → trackingNo (+ varsa PDF etiket).
import type { CarrierAdapter, CarrierCreds, SenderInfo, ShipInput, ShipResult } from "./types";

const HOST = (test: boolean) => (test ? "https://integration-test.hepsijet.com" : "https://integration.hepsijet.com");

export const hepsijetAdapter: CarrierAdapter = {
  async createShipment(creds: CarrierCreds, sender: SenderInfo, input: ShipInput, testMode: boolean): Promise<ShipResult> {
    const body = {
      referenceId: input.orderNo,
      desi: input.desi,
      volume: input.itemCount,
      recipient: { fullName: input.recipient.name, phoneNumber: input.recipient.phone ?? "", address: { addressLine: input.recipient.address, city: input.recipient.city ?? "", town: input.recipient.district ?? "" } },
      sender: { fullName: sender.name ?? "", phoneNumber: sender.phone ?? "", address: { addressLine: sender.address ?? "", city: sender.city ?? "", town: sender.district ?? "" } },
    };
    const res = await fetch(`${HOST(testMode)}/rest/integration/deliveryRequests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${creds.apiKey ?? ""}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Hepsijet HTTP ${res.status}`);
    const j = (await res.json()) as { trackingId?: string; barcode?: string; labelBase64?: string };
    const tracking = j.trackingId ?? j.barcode ?? input.orderNo;
    return {
      trackingNo: tracking, barcode: j.barcode ?? tracking,
      labelFormat: j.labelBase64 ? "pdf" : "html", labelData: j.labelBase64 ?? null, raw: j,
    };
  },
};
