// MNG Kargo adaptörü (REST). NOT: Endpoint/alan adları MNG entegrasyon dokümanı + creds ile KESİNLEŞİR
// ve sandbox deneme gönderisiyle doğrulanır. İskelet: token → createOrder → barkod; başarısızsa html fallback.
import type { CarrierAdapter, CarrierCreds, SenderInfo, ShipInput, ShipResult } from "./types";

const HOST = (test: boolean) => (test ? "https://testapi.mngkargo.com.tr" : "https://api.mngkargo.com.tr");

async function getToken(creds: CarrierCreds, test: boolean): Promise<string> {
  const res = await fetch(`${HOST(test)}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-IBM-Client-Id": creds.clientId ?? "", "X-IBM-Client-Secret": creds.clientSecret ?? "" },
    body: JSON.stringify({ customerNumber: creds.customerNumber, password: creds.password }),
  });
  if (!res.ok) throw new Error(`MNG token HTTP ${res.status}`);
  const j = (await res.json()) as { jwt?: string; token?: string };
  const t = j.jwt ?? j.token;
  if (!t) throw new Error("MNG token alınamadı");
  return t;
}

export const mngAdapter: CarrierAdapter = {
  async createShipment(creds: CarrierCreds, sender: SenderInfo, input: ShipInput, testMode: boolean): Promise<ShipResult> {
    const token = await getToken(creds, testMode);
    const body = {
      order: {
        referenceId: input.orderNo,
        barcode: input.orderNo,
        productCount: input.itemCount,
        desi: input.desi,
        kg: input.weight ?? undefined,
        content: input.note ?? "",
      },
      recipient: { name: input.recipient.name, phone: input.recipient.phone ?? "", address: input.recipient.address, city: input.recipient.city ?? "", district: input.recipient.district ?? "" },
      sender: { name: sender.name ?? "", phone: sender.phone ?? "", address: sender.address ?? "", city: sender.city ?? "", district: sender.district ?? "" },
    };
    const res = await fetch(`${HOST(testMode)}/standardcmdapi/createOrder`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-IBM-Client-Id": creds.clientId ?? "" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`MNG createOrder HTTP ${res.status}`);
    const j = (await res.json()) as { orderInvoiceId?: string; barcode?: string; trackingNumber?: string; shipmentId?: string };
    const tracking = j.trackingNumber ?? j.barcode ?? j.shipmentId ?? j.orderInvoiceId ?? input.orderNo;
    return { trackingNo: tracking, barcode: j.barcode ?? tracking, labelFormat: "html", labelData: null, raw: j };
  },
};
