"use server";
import { listCustomFields, createCustomField, updateCustomField, deleteCustomField, listChannelsPage, type CustomFieldRow, type CustomFieldInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface WooChannelOpt { id: string; name: string }

export async function fetchCustomFields(): Promise<CustomFieldRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCustomFields(tid);
}

export async function fetchWooChannelsForCf(): Promise<WooChannelOpt[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200 });
  return rows.filter((c) => c.status && c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name }));
}

export async function saveCustomField(id: string | null, input: CustomFieldInput): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!input.label.trim() || !input.acfKey.trim()) return { ok: false, error: "Ad ve ACF anahtarı zorunlu." };
  if (!input.channelIds || input.channelIds.length === 0) return { ok: false, error: "En az bir hedef site seçin." };
  if (id) await updateCustomField(tid, id, input); else await createCustomField(tid, input);
  return { ok: true };
}

export async function removeCustomField(id: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await deleteCustomField(tid, id);
  return { ok: true };
}
