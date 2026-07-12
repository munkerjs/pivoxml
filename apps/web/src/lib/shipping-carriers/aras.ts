// Aras Kargo adaptörü (SOAP). NOT: WSDL operasyon/alan adları Aras entegrasyon dokümanı + creds ile
// KESİNLEŞİR; sandbox ile doğrulanır. İskelet: SetOrder SOAP zarfı → integrationCode/tracking (regex parse).
import type { CarrierAdapter, CarrierCreds, SenderInfo, ShipInput, ShipResult } from "./types";

const HOST = (test: boolean) => (test ? "https://customertest.araskargo.com.tr" : "https://customerservices.araskargo.com.tr");
const esc = (s: string) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const arasAdapter: CarrierAdapter = {
  async createShipment(creds: CarrierCreds, sender: SenderInfo, input: ShipInput, testMode: boolean): Promise<ShipResult> {
    const integrationCode = input.orderNo;
    const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tem="http://tempuri.org/">
  <soap:Body>
    <tem:SetOrder>
      <tem:orderInfo>
        <tem:UserName>${esc(creds.username ?? "")}</tem:UserName>
        <tem:Password>${esc(creds.password ?? "")}</tem:Password>
        <tem:CustomerCode>${esc(creds.customerCode ?? "")}</tem:CustomerCode>
        <tem:IntegrationCode>${esc(integrationCode)}</tem:IntegrationCode>
        <tem:ReceiverName>${esc(input.recipient.name)}</tem:ReceiverName>
        <tem:ReceiverPhone1>${esc(input.recipient.phone ?? "")}</tem:ReceiverPhone1>
        <tem:ReceiverAddress>${esc(input.recipient.address)}</tem:ReceiverAddress>
        <tem:ReceiverCityName>${esc(input.recipient.city ?? "")}</tem:ReceiverCityName>
        <tem:ReceiverTownName>${esc(input.recipient.district ?? "")}</tem:ReceiverTownName>
        <tem:PieceCount>${input.itemCount}</tem:PieceCount>
        <tem:Desi>${input.desi}</tem:Desi>
      </tem:orderInfo>
    </tem:SetOrder>
  </soap:Body>
</soap:Envelope>`;
    const res = await fetch(`${HOST(testMode)}/ArasCargoIntegrationService.svc`, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: "http://tempuri.org/IArasCargoIntegrationService/SetOrder" },
      body: envelope,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Aras SOAP HTTP ${res.status}`);
    // Yanıttan takip/kargo kodu çıkar (alan adı dokümanla kesinleşir).
    const m = text.match(/<(?:TrackingNumber|CargoTrackingNumber|IntegrationCode)>([^<]+)</i);
    const tracking = m?.[1]?.trim() || integrationCode;
    return { trackingNo: tracking, barcode: tracking, labelFormat: "html", labelData: null, raw: text };
  },
};
