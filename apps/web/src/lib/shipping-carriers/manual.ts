// Manuel sağlayıcı — API'siz. Takip no verilmişse onu, yoksa siparişten deterministik bir referans üretir.
// Etiket runtime'da (etiket route) code128Svg ile HTML olarak basılır → labelData null.
import type { CarrierAdapter, ShipInput, ShipResult, CarrierCreds, SenderInfo } from "./types";

/** Deterministik referans (Math.random/Date YOK): sipariş no + kalem + desi'den türetir. */
function makeRef(input: ShipInput): string {
  const seed = `${input.orderNo}-${input.itemCount}-${Math.round(input.desi * 10)}`;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return `VLC${String(h).padStart(10, "0").slice(0, 10)}`;
}

export const manualAdapter: CarrierAdapter = {
  async createShipment(_creds: CarrierCreds, _sender: SenderInfo, input: ShipInput): Promise<ShipResult> {
    const tracking = (input.note && /^TRK:/.test(input.note)) ? input.note.replace(/^TRK:/, "").trim() : makeRef(input);
    return { trackingNo: tracking, barcode: tracking, labelFormat: "html", labelData: null };
  },
};
