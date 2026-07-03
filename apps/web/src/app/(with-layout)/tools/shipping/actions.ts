"use server";
import {
  listShippingCarriers, saveShippingCarrier, deleteShippingCarrier, estimateShipping,
  type ShippingCarrierRow, type ShippingCarrierInput, type ShippingEstimate,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getCarriers(): Promise<ShippingCarrierRow[]> {
  const t = await currentTenantId();
  return t ? listShippingCarriers(t) : [];
}
export async function saveCarrier(id: string | null, input: ShippingCarrierInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  if (!input.name.trim()) return { ok: false, error: "Firma adı gerekli." };
  const r = await saveShippingCarrier(t, id, input);
  return { ok: true, id: r.id };
}
export async function removeCarrier(id: string): Promise<{ ok: boolean }> {
  const t = await currentTenantId();
  if (!t) return { ok: false };
  await deleteShippingCarrier(t, id);
  return { ok: true };
}
export async function estimateForDesi(desi: number): Promise<ShippingEstimate[]> {
  const t = await currentTenantId();
  return t ? estimateShipping(t, desi) : [];
}
