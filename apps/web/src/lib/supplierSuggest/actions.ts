"use server";
// Tedarikçi bağlantı önerileri (manuel kart ↔ feed'de birebir SKU/barkod): özet (bildirim) + liste (popup).
import { listSupplierLinkSuggestions, type SupplierLinkSuggestion } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

/** Bildirim için: öneri anahtarları (kart:feedÜrünü). Yoksayılanlar istemcide (tarayıcıda) süzülür. */
export async function supplierSuggestionKeys(): Promise<string[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  try { return (await listSupplierLinkSuggestions(tid)).map((s) => `${s.mscId}:${s.fpId}`); } catch { return []; }
}

export async function supplierSuggestionList(): Promise<{ ok: boolean; rows: SupplierLinkSuggestion[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, rows: [], error: "Oturum yok." };
  try { return { ok: true, rows: await listSupplierLinkSuggestions(tid) }; } catch (e) { return { ok: false, rows: [], error: (e as Error).message }; }
}
