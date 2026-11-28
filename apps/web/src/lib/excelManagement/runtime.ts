import type { MscRow, ChannelCredentials } from "@velocity/db";
import { vstRequest } from "../woo/client";

/** Yayına özel geçici görünüm; XML kartının hiçbir alanı DB'ye geri yazılmaz. */
export interface RuntimeExcelOffer {
  id: string; revision: string; revisionAt: number;
  state: "active" | "confirmation" | "ended" | "exhausted";
  remainingStock: number; remainingQuota: number; safetyStock: number;
  expiresAt: Date | null; cost: number | string; costIncludesVat: boolean; vatRate: number;
  pricing: { checkoutGuard?: boolean; fxRate: number; discounts: number[]; supplierMargin: number; marginValue: number; marginType: "percent" | "fixed" | "multiplier"; extraShipping: number; extraProfit?: number };
  minOrderQuantity: number;
}
export function applyExcelOffer(msc: MscRow, offer: RuntimeExcelOffer | null, manualStock = 0, now = Date.now()) {
  if (!offer) return { msc, manualStock, managed: false, offer: null };
  if (offer.state === "ended" || offer.state === "exhausted" || offer.remainingQuota <= 0) {
    return { msc: msc.feedId ? msc : { ...msc, stock: 0 }, manualStock: 0, managed: true, offer };
  }
  const p = offer.pricing;
  const cost = Number(offer.cost) / (offer.costIncludesVat ? 1 + offer.vatRate / 100 : 1);
  const valid = Number.isFinite(cost) && cost > 0 && Number.isFinite(p.fxRate) && p.fxRate > 0;
  const active = valid && offer.state === "active" && !!offer.expiresAt && offer.expiresAt.getTime() > now && offer.remainingStock > offer.safetyStock;
  const stock = active ? Math.max(0, Math.floor(Math.min(offer.remainingQuota, offer.remainingStock - offer.safetyStock))) : 0;
  const minimum = Math.max(1, Math.floor(offer.minOrderQuantity));
  const view: MscRow = { ...msc, stock: stock >= minimum ? stock : 0, listPrice: String(valid ? cost : 0),
    fxRate: String(p.fxRate), vatRate: String(offer.vatRate), repricePrice: null, repriceByChannel: null,
    discount1: String(p.discounts[0] ?? 0), discount2: String(p.discounts[1] ?? 0), discount3: String(p.discounts[2] ?? 0),
    discount4: String(p.discounts[3] ?? 0), discount5: String(p.discounts[4] ?? 0),
    supplierMargin: String(p.supplierMargin), marginValue: String(p.marginValue), marginType: p.marginType,
    extraShipping: String(p.extraShipping + (p.extraProfit ?? 0)), orderIncrement: minimum };
  return { msc: view, manualStock: 0, managed: true, offer };
}
export function excelOfferMeta(offer: RuntimeExcelOffer | null, stock: number) {
  if (!offer) return [];
  const exhausted = offer.state === "ended" || offer.state === "exhausted" || offer.remainingQuota <= 0;
  return [
    { key: "_vst_excel_offer", value: exhausted ? "no" : "yes" },
    { key: "_vst_excel_offer_id", value: offer.id },
    { key: "_vst_excel_checkout_guard", value: offer.pricing.checkoutGuard === false ? "no" : "yes" },
    { key: "_vst_excel_revision", value: offer.revision },
    { key: "_vst_excel_revision_at", value: String(offer.revisionAt) },
    { key: "_vst_excel_expires", value: String(exhausted ? 0 : Math.floor((offer.expiresAt?.getTime() ?? 0) / 1000)) },
    { key: "_vst_excel_minimum", value: String(offer.minOrderQuantity) },
    { key: "_vst_excel_stop", value: stock <= 0 ? "yes" : "no" },
  ];
}
/** Destek yoksa Excel stok/fiyatını uygulandı sanma; hatayı senkron kuyruğunda görünür bırak. */
export async function requireExcelOfferSupport(credentials: ChannelCredentials) {
  const response = await vstRequest(credentials, "/status");
  const status = response.ok ? await response.json().catch(() => null) : null;
  if (status?.excel_offers_v1 !== true) throw new Error("Excel teklifi uygulanamadı: sitede Excel teklif korumasını destekleyen Velocity Storefront eklentisini yükleyin.");
}
