"use server";
// Sipariş detayı > Sözleşmeler: sipariş anında onaylanan Mesafeli Satış / Ön Bilgilendirme belgeleri sitede (eklenti ≥0.68.0)
// PDF olarak saklanır; panel listeyi okur, belgeyi /api/channels/<id>/orders/<orderId>/contracts/<doc> aktarır.
import { getChannelCredentials } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { vstRequest } from "@/lib/woo/client";

export interface OrderContractDoc { key: string; title: string; format: "pdf" | "html"; size: number }
export interface OrderContracts { ok: boolean; error?: string; unsupported?: boolean; documents: OrderContractDoc[]; acceptedAt: string | null; pdf: boolean }

export async function fetchOrderContracts(channelId: string, orderId: number): Promise<OrderContracts> {
  const empty = { documents: [], acceptedAt: null, pdf: false };
  const tid = await currentTenantId();
  const c = tid ? await getChannelCredentials(tid, channelId) : null;
  if (!c) return { ok: false, error: "Site bulunamadı.", ...empty };
  if (!Number.isInteger(orderId) || orderId <= 0) return { ok: false, error: "Geçersiz sipariş.", ...empty };
  try {
    const r = await vstRequest(c, `/orders/${orderId}/contracts`);
    const j = (await r.json().catch(() => ({}))) as { code?: string; message?: string; documents?: OrderContractDoc[]; accepted_at?: string | null; pdf?: boolean };
    // rest_no_route = eski eklenti (uç yok); vst_order = sipariş yok.
    if (r.status === 404 && j.code === "rest_no_route") return { ok: true, unsupported: true, ...empty };
    if (!r.ok) return { ok: false, error: j.message ?? `Site yanıtı HTTP ${r.status}`, ...empty };
    return { ok: true, documents: Array.isArray(j.documents) ? j.documents : [], acceptedAt: j.accepted_at ?? null, pdf: !!j.pdf };
  } catch {
    return { ok: false, error: "Siteye bağlanılamadı.", ...empty };
  }
}
