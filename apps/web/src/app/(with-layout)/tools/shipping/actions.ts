"use server";
import {
  listShippingCarriers, saveShippingCarrier, deleteShippingCarrier, estimateShipping,
  saveCarrierIntegration, getCarrierIntegrationMasked,
  type ShippingCarrierRow, type ShippingCarrierInput, type ShippingEstimate,
  type CarrierIntegrationInput, type CarrierIntegrationMasked,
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

// ——— Entegrasyon config ———
export async function getCarrierIntegration(carrierId: string): Promise<CarrierIntegrationMasked | null> {
  const t = await currentTenantId();
  return t ? getCarrierIntegrationMasked(t, carrierId) : null;
}
export async function saveCarrierIntegrationAction(carrierId: string, input: CarrierIntegrationInput): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  try { await saveCarrierIntegration(t, carrierId, input); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
