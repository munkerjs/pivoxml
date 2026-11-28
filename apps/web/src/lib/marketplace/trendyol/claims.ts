// Trendyol iade talepleri (claims): liste, onay, ret. SAF ayrıştırıcı + ağ çağrıları. Onay/ret YALNIZ kullanıcı onayıyla çağrılır.
// Worker'dan da çağrılabilir: yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { tyError, tyRequest, tySellerId } from "./client";

export type TyClaimStatus = "Created" | "WaitingInAction" | "InAnalysis" | "Accepted" | "Rejected" | "Cancelled" | "Unresolved" | "WaitingFraudCheck";
export const CLAIM_STATUS_LABEL: Record<string, string> = {
  Created: "Oluşturuldu", WaitingInAction: "Aksiyon bekliyor", InAnalysis: "Analizde", Accepted: "Onaylandı", Rejected: "Reddedildi",
  Cancelled: "İptal", Unresolved: "İhtilaflı", WaitingFraudCheck: "Kontrol bekliyor",
};

export interface TyClaimItem {
  id: string; status: string; customerReason: string | null; customerReasonCode: string | null; trendyolReason: string | null;
  autoApproveAt: string | null; note: string | null; resolved: boolean;
}
export interface TyClaimLine { productName: string; barcode: string | null; merchantSku: string | null; price: number | null; category: string | null; items: TyClaimItem[] }
export interface TyClaim {
  id: string; orderNumber: string; orderDate: string | null; claimDate: string | null; customer: string;
  cargoProvider: string | null; cargoTrackingNumber: string | null; cargoTrackingLink: string | null;
  lines: TyClaimLine[];
  /** Satıcı aksiyonu bekleyen kalem kimlikleri (onay/ret yalnız bunlar için). */
  actionable: string[];
}

const str = (v: unknown) => (v == null || v === "" ? null : String(v));
const iso = (v: unknown) => (Number(v) > 0 ? new Date(Number(v)).toISOString() : null);

export function mapTrendyolClaim(x: any): TyClaim {
  const lines: TyClaimLine[] = ((x?.items ?? []) as any[]).map((it) => ({
    productName: String(it?.orderLine?.productName ?? ""), barcode: str(it?.orderLine?.barcode), merchantSku: str(it?.orderLine?.merchantSku),
    price: it?.orderLine?.price != null ? Number(it.orderLine.price) : null, category: str(it?.orderLine?.productCategory),
    items: ((it?.claimItems ?? []) as any[]).map((ci) => ({
      id: String(ci?.id ?? ""), status: String(ci?.claimItemStatus?.name ?? ""),
      customerReason: str(ci?.customerClaimItemReason?.name), customerReasonCode: str(ci?.customerClaimItemReason?.code),
      trendyolReason: str(ci?.trendyolClaimItemReason?.name), autoApproveAt: iso(ci?.autoApproveDate), note: str(ci?.note), resolved: !!ci?.resolved,
    })),
  }));
  return {
    id: String(x?.id ?? x?.claimId ?? ""), orderNumber: String(x?.orderNumber ?? ""), orderDate: iso(x?.orderDate), claimDate: iso(x?.claimDate),
    customer: [x?.customerFirstName, x?.customerLastName].filter(Boolean).join(" ") || "—",
    cargoProvider: str(x?.cargoProviderName), cargoTrackingNumber: str(x?.cargoTrackingNumber), cargoTrackingLink: str(x?.cargoTrackingLink),
    lines,
    actionable: lines.flatMap((l) => l.items.filter((i) => i.status === "WaitingInAction").map((i) => i.id)),
  };
}

export async function fetchTrendyolClaims(c: ChannelCredentials, q: { status?: TyClaimStatus; page?: number; size?: number }): Promise<{ items: TyClaim[]; total: number }> {
  const sp = new URLSearchParams({ page: String(q.page ?? 0), size: String(q.size ?? 50) });
  if (q.status) sp.set("claimItemStatus", q.status);
  const res = await tyRequest(c, `/order/sellers/${tySellerId(c)}/claims?${sp}`);
  if (!res.ok) throw new Error(await tyError(res));
  const j = (await res.json()) as { content?: any[]; totalElements?: number };
  const items = (j.content ?? []).map(mapTrendyolClaim);
  items.sort((a, b) => (b.claimDate ?? "").localeCompare(a.claimDate ?? ""));
  return { items, total: Number(j.totalElements ?? items.length) };
}

export async function fetchTrendyolClaimReasons(c: ChannelCredentials): Promise<{ id: number; name: string }[]> {
  const res = await tyRequest(c, `/order/claim-issue-reasons`);
  if (!res.ok) throw new Error(await tyError(res));
  const j = (await res.json()) as any[];
  return (Array.isArray(j) ? j : []).map((r) => ({ id: Number(r?.id), name: String(r?.name ?? "") })).filter((r) => r.id > 0 && r.name);
}

export async function approveTrendyolClaim(c: ChannelCredentials, claimId: string, itemIds: string[]): Promise<void> {
  const res = await tyRequest(c, `/order/sellers/${tySellerId(c)}/claims/${encodeURIComponent(claimId)}/items/approve`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ claimLineItemIdList: itemIds, params: {} }),
  });
  if (!res.ok) throw new Error(await tyError(res));
}

/** Ret = "talep oluştur" (issue). Bazı sebepler belge/fotoğraf ister → Trendyol hata döner, kullanıcı panelden yapar. */
export async function rejectTrendyolClaim(c: ChannelCredentials, claimId: string, itemIds: string[], reasonId: number, description: string): Promise<void> {
  const sp = new URLSearchParams({ claimIssueReasonId: String(reasonId), claimItemIdList: itemIds.join(","), description });
  const res = await tyRequest(c, `/order/sellers/${tySellerId(c)}/claims/${encodeURIComponent(claimId)}/issue?${sp}`, {
    // Uç multipart bekler (isteğe bağlı dosyalar); istemcinin JSON başlığını ezmek için gövdeyi elle kuruyoruz (dosyasız).
    method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=pivoxmlclaim" }, body: "--pivoxmlclaim--\r\n",
  });
  if (!res.ok) throw new Error(await tyError(res));
}
