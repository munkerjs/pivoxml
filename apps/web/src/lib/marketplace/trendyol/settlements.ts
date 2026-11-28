// Trendyol hakediş (Cari Hesap Ekstresi, finance/che settlements) — yalnız OKUR. SAF ayrıştırıcı + özet + ağ çağrısı.
// Satır işareti: credit > 0 → satıcı lehine (+), debt > 0 → aleyhine (−). sellerRevenue = tutar − komisyon (satır başına).
// Worker'dan da çağrılabilir: yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { tyError, tyRequest, tySellerId } from "./client";

/** Sipariş kalemine bağlı hareket türleri (API transactionType). */
export const SETTLEMENT_TYPES = ["Sale", "Return", "Discount", "DiscountCancel", "Coupon", "CouponCancel", "ProvisionPositive", "ProvisionNegative", "ManualRefund", "ManualRefundCancel", "TYDiscount", "TYDiscountCancel", "TYCoupon", "TYCouponCancel"] as const;
export type SettlementType = (typeof SETTLEMENT_TYPES)[number];
export type SettlementKind = "sale" | "return" | "discount" | "other";

export interface TySettlement {
  id: string; kind: SettlementKind; type: string; orderNumber: string | null; barcode: string | null;
  at: string | null; orderDate: string | null;
  /** İşaretli tutarlar (+ satıcı lehine). amount = brüt (credit − debt), commission = kesilen komisyon (+ = kesildi), net = satıcıya kalan. */
  amount: number; commission: number; net: number; commissionRate: number | null;
  paymentDate: string | null; paid: boolean;
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const iso = (v: unknown) => (Number(v) > 0 ? new Date(Number(v)).toISOString() : null);

export function kindOf(apiType: SettlementType | string): SettlementKind {
  if (apiType === "Sale") return "sale";
  if (apiType === "Return") return "return";
  if (/Discount|Coupon/.test(apiType)) return "discount";
  return "other";
}

export function mapSettlement(r: any, apiType: string): TySettlement {
  const credit = num(r?.credit), debt = num(r?.debt);
  const sign = credit > 0 ? 1 : debt > 0 ? -1 : 0;
  const commission = Math.abs(num(r?.commissionAmount)) * sign;
  const revenue = r?.sellerRevenue != null ? Math.abs(num(r.sellerRevenue)) * sign : credit - debt - commission;
  return {
    id: String(r?.id ?? ""), kind: kindOf(apiType), type: String(r?.transactionType ?? apiType),
    orderNumber: r?.orderNumber != null ? String(r.orderNumber) : null, barcode: r?.barcode ? String(r.barcode) : null,
    at: iso(r?.transactionDate), orderDate: iso(r?.orderDate),
    amount: round2(credit - debt), commission: round2(commission), net: round2(revenue),
    commissionRate: r?.commissionRate != null ? num(r.commissionRate) : null,
    paymentDate: iso(r?.paymentDate), paid: r?.paymentOrderId != null,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface SettlementOrder {
  orderNumber: string; orderDate: string | null;
  sales: number; commission: number; discounts: number; returns: number; other: number; net: number;
  paid: boolean; paymentDate: string | null; lines: number;
}
export interface SettlementTotals { sales: number; commission: number; discounts: number; returns: number; other: number; net: number; paidNet: number; unpaidNet: number; orders: number; rows: number }

/** Hareketleri sipariş başına toplar. discounts/returns NEGATİF değerlerdir (net etkisi). */
export function summarizeSettlements(rows: TySettlement[]): { orders: SettlementOrder[]; totals: SettlementTotals } {
  const m = new Map<string, SettlementOrder>();
  const t: SettlementTotals = { sales: 0, commission: 0, discounts: 0, returns: 0, other: 0, net: 0, paidNet: 0, unpaidNet: 0, orders: 0, rows: rows.length };
  for (const r of rows) {
    const key = r.orderNumber ?? `-${r.id}`;
    const o = m.get(key) ?? { orderNumber: r.orderNumber ?? "—", orderDate: r.orderDate, sales: 0, commission: 0, discounts: 0, returns: 0, other: 0, net: 0, paid: true, paymentDate: null, lines: 0 };
    o.lines++;
    if (r.kind === "sale") o.sales += r.amount;
    else if (r.kind === "return") o.returns += r.net;
    else if (r.kind === "discount") o.discounts += r.net;
    else o.other += r.net;
    if (r.kind === "sale") o.commission += r.commission;
    else if (r.kind === "return") o.commission += r.commission; // iade: komisyon geri (işaret −)
    o.net += r.net;
    if (!r.paid) o.paid = false;
    if (r.paymentDate && (!o.paymentDate || r.paymentDate > o.paymentDate)) o.paymentDate = r.paymentDate;
    if (r.paid) t.paidNet += r.net; else t.unpaidNet += r.net;
    m.set(key, o);
  }
  const orders = [...m.values()].map((o) => ({ ...o, sales: round2(o.sales), commission: round2(o.commission), discounts: round2(o.discounts), returns: round2(o.returns), other: round2(o.other), net: round2(o.net) }));
  for (const o of orders) { t.sales += o.sales; t.commission += o.commission; t.discounts += o.discounts; t.returns += o.returns; t.other += o.other; t.net += o.net; }
  for (const k of ["sales", "commission", "discounts", "returns", "other", "net", "paidNet", "unpaidNet"] as const) t[k] = round2(t[k]);
  t.orders = orders.length;
  return { orders, totals: t };
}

/** Panel kârı ↔ gerçek: panel kârı tahmini komisyonla hesaplanır; gerçekte kesilen (komisyon + satıcı indirimi + iade) farkı kâra yansıtılır. */
export function realProfit(o: SettlementOrder, panel: { profit: number | null; commission: number | null }): number | null {
  if (panel.profit == null) return null;
  const actualDeduction = o.sales - o.net; // komisyon + indirim + iade (+ diğer)
  return round2(panel.profit + (panel.commission ?? 0) - actualDeduction);
}

/** [from, to] aralığını en çok 15 günlük pencerelere böler (API sınırı). */
export function windows15(from: Date, to: Date): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const step = 15 * 86_400_000 - 1;
  for (let s = from.getTime(); s < to.getTime(); s += step + 1) out.push({ start: s, end: Math.min(s + step, to.getTime()) });
  return out;
}

/** Aralıktaki tüm hareketleri çeker (tür × 15 günlük pencere × sayfa). En çok `maxRows` satır. */
export async function fetchTrendyolSettlements(c: ChannelCredentials, from: Date, to: Date, maxRows = 30_000): Promise<{ rows: TySettlement[]; truncated: boolean }> {
  const rows: TySettlement[] = [];
  const sid = tySellerId(c);
  for (const w of windows15(from, to)) {
    for (const type of SETTLEMENT_TYPES) {
      for (let page = 0; page < 50; page++) {
        const res = await tyRequest(c, `/finance/che/sellers/${sid}/settlements?startDate=${w.start}&endDate=${w.end}&transactionType=${type}&page=${page}&size=1000`);
        if (!res.ok) {
          // Hesapta tanımsız tür bazı satıcılarda 400 döner → o türü atla; yetki/oturum hatası tüm işi durdurur.
          if (res.status === 400 && type !== "Sale") break;
          throw new Error(await tyError(res));
        }
        const j = (await res.json()) as { content?: any[]; totalPages?: number };
        for (const r of j.content ?? []) rows.push(mapSettlement(r, type));
        if (rows.length >= maxRows) return { rows, truncated: true };
        if (!j.content?.length || page + 1 >= Number(j.totalPages ?? 1)) break;
      }
    }
  }
  return { rows, truncated: false };
}

// ————————————————————————— Kargo faturaları (sipariş başına gerçek kargo bedeli) —————————————————————————
// Trendyol kargo bedelini birkaç günde bir "Kargo Fatura" (otherfinancials DeductionInvoices) olarak keser; faturanın kalemleri
// (cargo-invoice/{seri}/items) sipariş numarası + tutar + desi verir. Fatura toplamı = kalemler toplamı (canlıda doğrulandı, 2026-11-29).

export interface TyCargoItem { orderNumber: string; type: string; amount: number; desi: number | null }
export interface CargoCharge { orderNumber: string; shipping: number; returns: number; total: number; desi: number | null; parcels: number }

export function mapCargoItem(r: any): TyCargoItem | null {
  if (r?.orderNumber == null) return null;
  return { orderNumber: String(r.orderNumber), type: String(r.shipmentPackageType ?? ""), amount: num(r.amount), desi: r.desi != null ? num(r.desi) : null };
}

/** Kalemleri sipariş başına toplar. "İade Kargo Bedeli" ayrı tutulur; desi gönderi kalemlerinin en büyüğü. */
export function summarizeCargo(items: TyCargoItem[]): Map<string, CargoCharge> {
  const m = new Map<string, CargoCharge>();
  for (const it of items) {
    const o = m.get(it.orderNumber) ?? { orderNumber: it.orderNumber, shipping: 0, returns: 0, total: 0, desi: null, parcels: 0 };
    if (it.type.toLocaleLowerCase("tr").includes("iade")) o.returns += it.amount;
    else { o.shipping += it.amount; o.parcels++; if (it.desi != null) o.desi = Math.max(o.desi ?? 0, it.desi); }
    o.total += it.amount;
    m.set(it.orderNumber, o);
  }
  for (const o of m.values()) { o.shipping = round2(o.shipping); o.returns = round2(o.returns); o.total = round2(o.total); }
  return m;
}

/** Kargo faturası KDV dahildir; panel kârı KDV hariç olduğundan kâra KDV hariç tutar yansıtılır (%20). */
export const CARGO_VAT = 20;
export const cargoExVat = (amount: number) => round2(amount / (1 + CARGO_VAT / 100));

/** [from, to] siparişlerinin kargo faturaları: fatura siparişten sonra kesildiği için `to`'dan sonraki 21 gün de taranır. */
export async function fetchTrendyolCargoCharges(c: ChannelCredentials, from: Date, to: Date): Promise<{ charges: Map<string, CargoCharge>; invoices: number; lastInvoiceAt: string | null }> {
  const sid = tySellerId(c);
  const until = new Date(Math.min(Date.now(), to.getTime() + 21 * 86_400_000));
  const invoices: { id: string; at: number }[] = [];
  for (const w of windows15(from, until)) {
    for (let page = 0; page < 20; page++) {
      const res = await tyRequest(c, `/finance/che/sellers/${sid}/otherfinancials?startDate=${w.start}&endDate=${w.end}&transactionType=DeductionInvoices&page=${page}&size=500`);
      if (!res.ok) throw new Error(await tyError(res));
      const j = (await res.json()) as { content?: any[]; totalPages?: number };
      for (const r of j.content ?? []) if (/kargo/i.test(String(r?.transactionType ?? "")) && r?.id) invoices.push({ id: String(r.id), at: num(r.transactionDate) });
      if (!j.content?.length || page + 1 >= Number(j.totalPages ?? 1)) break;
    }
  }
  const uniq = [...new Map(invoices.map((i) => [i.id, i])).values()];
  const items: TyCargoItem[] = [];
  for (const inv of uniq) {
    for (let page = 0; page < 50; page++) {
      const res = await tyRequest(c, `/finance/che/sellers/${sid}/cargo-invoice/${encodeURIComponent(inv.id)}/items?page=${page}&size=500`);
      if (!res.ok) throw new Error(await tyError(res));
      const j = (await res.json()) as { content?: any[]; totalPages?: number };
      for (const r of j.content ?? []) { const it = mapCargoItem(r); if (it) items.push(it); }
      if (!j.content?.length || page + 1 >= Number(j.totalPages ?? 1)) break;
    }
  }
  const last = uniq.reduce((a, i) => Math.max(a, i.at), 0);
  return { charges: summarizeCargo(items), invoices: uniq.length, lastInvoiceAt: last > 0 ? new Date(last).toISOString() : null };
}
