// Yurtiçi Kargo adaptörü (SOAP). NOT: WSDL operasyon/alan adları Yurtiçi entegrasyon dokümanı + creds ile
// KESİNLEŞİR; sandbox ile doğrulanır. İskelet: createShipment SOAP zarfı → cargoKey/tracking (regex parse).
import type { CarrierAdapter, CarrierCreds, SenderInfo, ShipInput, ShipResult } from "./types";

const HOST = (test: boolean) => (test ? "https://testwebservices.yurticikargo.com" : "https://webservices.yurticikargo.com");
const esc = (s: string) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const yurticiAdapter: CarrierAdapter = {
  async createShipment(creds: CarrierCreds, sender: SenderInfo, input: ShipInput, testMode: boolean): Promise<ShipResult> {
    const cargoKey = input.orderNo;
    const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ser="http://service.ws.yurtici.com/">
  <soapenv:Body>
    <ser:createShipment>
      <wsUserName>${esc(creds.username ?? "")}</wsUserName>
      <wsPassword>${esc(creds.password ?? "")}</wsPassword>
      <userLanguage>TR</userLanguage>
      <ShippingOrderVO>
        <cargoKey>${esc(cargoKey)}</cargoKey>
        <invoiceKey>${esc(input.orderNo)}</invoiceKey>
        <receiverCustName>${esc(input.recipient.name)}</receiverCustName>
        <receiverPhone1>${esc(input.recipient.phone ?? "")}</receiverPhone1>
        <receiverAddress>${esc(input.recipient.address)}</receiverAddress>
        <cityName>${esc(input.recipient.city ?? "")}</cityName>
        <townName>${esc(input.recipient.district ?? "")}</townName>
        <totalCount>${input.itemCount}</totalCount>
        <desi>${input.desi}</desi>
      </ShippingOrderVO>
    </ser:createShipment>
  </soapenv:Body>
</soapenv:Envelope>`;
    const res = await fetch(`${HOST(testMode)}/KOPSWebServices/ShippingOrderDispatcherServices?wsdl`, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: "" },
      body: envelope,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Yurtiçi SOAP HTTP ${res.status}`);
    const m = text.match(/<(?:cargoKey|jobId|trackingNumber)>([^<]+)</i);
    const tracking = m?.[1]?.trim() || cargoKey;
    return { trackingNo: tracking, barcode: tracking, labelFormat: "html", labelData: null, raw: text };
  },
};
