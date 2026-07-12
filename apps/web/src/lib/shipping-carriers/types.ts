// Kargo adaptörü ortak arayüzü (pazaryeri adaptör deseninin aynısı).

export interface ShipRecipient {
  name: string; phone?: string | null; address: string; city?: string | null; district?: string | null;
}
export interface ShipInput {
  orderNo: string;               // müşteriye görünen sipariş no
  recipient: ShipRecipient;
  desi: number;                  // ücretlendirilebilir desi
  weight?: number;               // kg (varsa)
  itemCount: number;
  note?: string | null;
}
export interface ShipResult {
  trackingNo: string;
  barcode: string;               // etiket barkodu (genelde trackingNo)
  labelFormat: "html" | "pdf" | "zpl" | "png";
  labelData: string | null;      // base64 (pdf/zpl/png) veya null (html runtime code128 ile üretir)
  raw?: unknown;
}

/** Sağlayıcıya özgü kimlik alanları düz metin olarak (server'da decrypt edilmiş). */
export type CarrierCreds = Record<string, string>;
/** Gönderici bilgisi (etiket için): ad/adres/il/ilçe/telefon vb. */
export type SenderInfo = Record<string, string>;

export interface CarrierAdapter {
  createShipment(creds: CarrierCreds, sender: SenderInfo, input: ShipInput, testMode: boolean): Promise<ShipResult>;
  trackShipment?(creds: CarrierCreds, trackingNo: string, testMode: boolean): Promise<{ status: string; raw?: unknown }>;
  cancelShipment?(creds: CarrierCreds, trackingNo: string, testMode: boolean): Promise<{ ok: boolean }>;
}

/** Kimlik alan tanımı — config formu bunu okur. */
export interface CredField { key: string; label: string; secret?: boolean }
/** Config formu + seçim için sağlayıcı meta bilgisi. */
export interface ShippingProviderMeta {
  key: string; label: string; available: boolean; description: string;
  credFields: CredField[];   // manuel için boş
}
