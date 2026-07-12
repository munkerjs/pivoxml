"use server";
// Sipariş Otomasyonları — tenant-scope CRUD. Kural motoru sipariş senkronu/webhook içinde çalışır.
import {
  listOrderAutomations, createOrderAutomation, updateOrderAutomation,
  deleteOrderAutomation, setOrderAutomationEnabled,
  type OrderAutomationRow, type AutomationInput,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getAutomations(): Promise<OrderAutomationRow[]> {
  const t = await currentTenantId();
  return t ? listOrderAutomations(t) : [];
}

function validate(input: AutomationInput): string | null {
  if (!input.name.trim()) return "Kural adı gerekli.";
  if (!input.conditions.length) return "En az bir koşul ekleyin.";
  if (!input.actions.length) return "En az bir aksiyon ekleyin.";
  for (const c of input.conditions) {
    if (!c.field || !c.op) return "Eksik koşul (alan/işleç).";
    if (c.op !== "is_true" && c.op !== "is_false" && !String(c.value ?? "").trim()) return "Koşul değeri boş olamaz.";
  }
  return null;
}

export async function saveAutomation(id: string | null, input: AutomationInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  const err = validate(input);
  if (err) return { ok: false, error: err };
  try {
    if (id) { await updateOrderAutomation(t, id, input); return { ok: true, id }; }
    const newId = await createOrderAutomation(t, input);
    return { ok: true, id: newId };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function toggleAutomation(id: string, enabled: boolean): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  try { await setOrderAutomationEnabled(t, id, enabled); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removeAutomation(id: string): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  try { await deleteOrderAutomation(t, id); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}
