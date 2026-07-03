"use server";
import {
  acceptMergeSuggestion, rejectMergeSuggestion, listMergeSuggestionsPage,
  rejectMergeSuggestions, acceptMergeSuggestions, acceptAllBarcodeSuggestions,
  type MergeGridRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { computeMscPricing } from "@/lib/msc/pricing";

export interface MergeSide {
  name: string; brand: string | null; barcode: string | null; image: string | null; netCostTRY: number;
  supplier?: string | null; feed?: string | null; price?: string | null; currency?: string | null; stock?: number;
}
export interface MergeCard {
  id: string; mscId: string; candFeedProductId: string;
  method: "barcode" | "trigram"; score: number;
  msc: MergeSide; cand: MergeSide;
}
export interface MergePage { rows: MergeCard[]; total: number; barcodeCount: number; pageCount: number }

const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;

function enrich(r: MergeGridRow): MergeCard {
  const mscNet = computeMscPricing({
    listPrice: num(r.mscListPrice), fxRate: num(r.mscFxRate) || 1,
    discounts: [r.mscD1, r.mscD2, r.mscD3, r.mscD4, r.mscD5].map(num),
    supplierMargin: 0, marginValue: 0, marginType: "percent", vatRate: 0, extraShipping: 0,
  }).netCostTRY;

  const cp = num(r.candPrice), conv = num(r.candPriceConverted);
  const candFx = r.candCurrency && r.candCurrency !== "TRY" && cp > 0 && conv > 0 ? conv / cp : 1;
  const candNet = computeMscPricing({
    listPrice: cp, fxRate: candFx,
    discounts: r.candDiscountsEnabled ? [r.candD1, r.candD2, r.candD3, r.candD4, r.candD5].map(num) : [],
    supplierMargin: 0, marginValue: 0, marginType: "percent", vatRate: 0, extraShipping: 0,
  }).netCostTRY;

  return {
    id: r.id, mscId: r.mscId, candFeedProductId: r.candFeedProductId,
    method: r.method, score: num(r.score),
    msc: { name: r.mscName, brand: r.mscBrand, barcode: r.mscBarcode, image: r.mscImages?.[0] ?? null, netCostTRY: mscNet },
    cand: {
      name: r.candName ?? "—", brand: r.candBrand, barcode: r.candGtin, image: r.candImages?.[0] ?? null, netCostTRY: candNet,
      supplier: r.candSupplier, feed: r.candFeed, price: r.candPrice, currency: r.candCurrency, stock: r.candStock,
    },
  };
}

export async function getMergePage(pageIndex: number, pageSize: number, method?: "barcode" | "trigram", search?: string): Promise<MergePage> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0, barcodeCount: 0, pageCount: 1 };
  const { rows, total, barcodeCount } = await listMergeSuggestionsPage(tid, { pageIndex, pageSize, method, search });
  return { rows: rows.map(enrich), total, barcodeCount, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function acceptMerge(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return acceptMergeSuggestion(tid, id);
}
export async function rejectMerge(id: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await rejectMergeSuggestion(tid, id);
  return { ok: true };
}
export async function bulkAccept(ids: string[]): Promise<{ ok: boolean; count: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, count: 0 };
  return { ok: true, count: await acceptMergeSuggestions(tid, ids) };
}
export async function bulkReject(ids: string[]): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await rejectMergeSuggestions(tid, ids);
  return { ok: true };
}
export async function acceptAllBarcode(): Promise<{ ok: boolean; count: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, count: 0 };
  return { ok: true, count: await acceptAllBarcodeSuggestions(tid) };
}
