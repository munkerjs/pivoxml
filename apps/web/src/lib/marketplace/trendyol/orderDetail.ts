// Trendyol sipariş paketinin TÜM ayrıntıları (canlı, getShipmentPackages) → ekran için sade yapı. SAF ayrıştırıcı + ağ çağrısı.
// Worker'dan da çağrılabilir: yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { tyError, tyRequest, tySellerId } from "./client";

export interface TyAddress {
  name: string | null; company: string | null; address: string | null; district: string | null; city: string | null;
  neighborhood: string | null; postalCode: string | null; phone: string | null; taxOffice: string | null; taxNumber: string | null;
}
export interface TyLine {
  /** Trendyol orderLineId (paket bölmede kullanılır). */
  lineId: number | null;
  name: string; barcode: string | null; merchantSku: string | null; color: string | null; size: string | null; quantity: number;
  price: number | null; amount: number | null; discount: number | null; tyDiscount: number | null; vatRate: number | null; status: string | null;
}
export interface TyPackageDetail {
  packageId: string; orderNumber: string; status: string; orderDate: string | null;
  customerName: string | null; customerEmail: string | null; identityNumber: string | null;
  shipment: TyAddress | null; invoice: TyAddress | null; commercial: boolean;
  grossAmount: number | null; totalDiscount: number | null; totalTyDiscount: number | null; totalPrice: number | null; currency: string;
  cargoProvider: string | null; trackingNumber: string | null; trackingLink: string | null; cargoDeci: number | null; whoPays: string | null;
  deliveryType: string | null; fastDelivery: boolean; agreedDeliveryDate: string | null; estimatedDelivery: { start: string | null; end: string | null };
  originShipmentDate: string | null; lastModified: string | null; invoiceLink: string | null; giftBox: boolean; micro: boolean;
  lines: TyLine[]; history: { status: string; at: string | null }[];
}

const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const num = (v: unknown): number | null => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const date = (v: unknown): string | null => { const n = Number(v); return v != null && Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null; };

function addr(a: any): TyAddress | null {
  if (!a || typeof a !== "object") return null;
  const name = str(a.fullName) ?? ([a.firstName, a.lastName].filter(Boolean).join(" ") || null);
  return {
    name, company: str(a.company), address: str(a.fullAddress) ?? ([a.address1, a.address2].filter(Boolean).join(" ") || null),
    district: str(a.district), city: str(a.city), neighborhood: str(a.neighborhood), postalCode: str(a.postalCode),
    phone: str(a.phone), taxOffice: str(a.taxOffice), taxNumber: str(a.taxNumber),
  };
}

export function mapTrendyolPackage(o: any): TyPackageDetail {
  const lines: any[] = Array.isArray(o?.lines) ? o.lines : [];
  const hist: any[] = Array.isArray(o?.packageHistories) ? o.packageHistories : [];
  return {
    packageId: String(o?.id ?? o?.shipmentPackageId ?? ""), orderNumber: String(o?.orderNumber ?? ""),
    status: String(o?.shipmentPackageStatus ?? o?.status ?? ""), orderDate: date(o?.orderDate),
    customerName: [o?.customerFirstName, o?.customerLastName].filter(Boolean).join(" ") || null,
    customerEmail: str(o?.customerEmail), identityNumber: str(o?.tcIdentityNumber),
    shipment: addr(o?.shipmentAddress), invoice: addr(o?.invoiceAddress), commercial: !!o?.commercial,
    grossAmount: num(o?.grossAmount), totalDiscount: num(o?.totalDiscount), totalTyDiscount: num(o?.totalTyDiscount),
    totalPrice: num(o?.totalPrice), currency: String(o?.currencyCode ?? "TRY"),
    cargoProvider: str(o?.cargoProviderName), trackingNumber: str(o?.cargoTrackingNumber), trackingLink: str(o?.cargoTrackingLink),
    cargoDeci: num(o?.cargoDeci), whoPays: str(o?.whoPays), deliveryType: str(o?.deliveryType),
    fastDelivery: !!o?.fastDelivery, agreedDeliveryDate: date(o?.agreedDeliveryDate),
    estimatedDelivery: { start: date(o?.estimatedDeliveryStartDate), end: date(o?.estimatedDeliveryEndDate) },
    originShipmentDate: date(o?.originShipmentDate), lastModified: date(o?.lastModifiedDate),
    invoiceLink: str(o?.invoiceLink), giftBox: !!o?.giftBoxRequested, micro: !!o?.micro,
    lines: lines.map((l) => ({
      lineId: num(l?.id), name: String(l?.productName ?? ""), barcode: str(l?.barcode), merchantSku: str(l?.merchantSku), color: str(l?.productColor),
      size: str(l?.productSize), quantity: Number(l?.quantity ?? 0), price: num(l?.price), amount: num(l?.amount),
      discount: num(l?.discount), tyDiscount: num(l?.tyDiscount), vatRate: num(l?.vatRate),
      status: str(l?.orderLineItemStatusName),
    })),
    history: hist.map((h) => ({ status: String(h?.status ?? ""), at: date(h?.createdDate) }))
      .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "")),
  };
}

/** Sipariş numarasıyla paket(ler)i çeker. Trendyol tarih aralığı en çok 2 hafta → sipariş tarihinin çevresi sorulur. */
export async function fetchTrendyolOrderPackages(c: ChannelCredentials, orderNumber: string, orderDate: Date | null): Promise<TyPackageDetail[]> {
  const sp = new URLSearchParams({ orderNumber, size: "50" });
  if (orderDate) {
    const t = orderDate.getTime();
    sp.set("startDate", String(t - 86_400_000)); sp.set("endDate", String(Math.min(Date.now(), t + 13 * 86_400_000)));
  }
  const res = await tyRequest(c, `/order/sellers/${tySellerId(c)}/orders?${sp}`);
  if (!res.ok) throw new Error(await tyError(res));
  const j = (await res.json()) as { content?: any[] };
  return (j.content ?? []).map(mapTrendyolPackage);
}
