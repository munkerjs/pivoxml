"use server";
// Yayınlanan Ürünler > Geçici Değişiklikler: koşula uyan kartlarda adet artışı / ağırlığı geçici değiştir, geri al.
import { revalidatePath } from "next/cache";
import {
  previewTempChange, applyTempChange, revertTempChange, updateTempChange, listTempChanges, listTempChangeItems, normalizeTempUpdates,
  listWooChannelOptions, logAuditEvents,
  type TempScope, type TempUpdate, type TempPreviewRow, type TempChangeRow, type TempChangeItemRow,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
async function tid(): Promise<string> {
  const t = await currentTenantId();
  if (!t) throw new Error("Oturum yok.");
  return t;
}
const cleanScope = (s: TempScope): TempScope => ({
  logic: s.logic === "or" ? "or" : "and",
  conditions: (s.conditions ?? []).slice(0, 30).map((c) => ({ field: c.field, operator: c.operator, value: String(c.value ?? "").slice(0, 2000) })),
  channelId: s.channelId && /^[0-9a-f-]{36}$/i.test(s.channelId) ? s.channelId : null,
});

export async function tempChangeSitesAction(): Promise<{ id: string; name: string }[]> {
  return (await listWooChannelOptions(await tid())).map((c) => ({ id: c.id, name: c.name }));
}
export async function previewTempChangeAction(scope: TempScope, page = 0, search = "", changeId?: string): Promise<R<{ total: number; inOther: number; filtered: number; rows: TempPreviewRow[] }>> {
  try {
    const r = await previewTempChange(await tid(), cleanScope(scope), { page, pageSize: 50, search, changeId: changeId && /^[0-9a-f-]{36}$/i.test(changeId) ? changeId : undefined });
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message || "Önizleme başarısız" }; }
}
export async function applyTempChangeAction(input: { name: string; scope: TempScope; updates: TempUpdate[] }): Promise<R<{ id: string; products: number; skippedOther: number; pubs: number }>> {
  const t = await tid();
  const updates = normalizeTempUpdates(input.updates ?? []);
  if (typeof updates === "string") return { ok: false, error: updates };
  const scope = cleanScope(input.scope);
  if (!scope.conditions.length) return { ok: false, error: "En az bir koşul ekleyin (koşulsuz değişiklik tüm yayınlı ürünlere uygulanırdı)." };
  const name = (input.name ?? "").trim().slice(0, 120) || `Geçici değişiklik ${new Date().toLocaleString("tr-TR")}`;
  try {
    const uid = await currentUserId().catch(() => null);
    const r = await applyTempChange(t, { name, scope, updates, userId: uid ?? null });
    await logAuditEvents(t, [{ userId: uid ?? null, action: "msc.temp_change.apply", entity: "msc_temp_change", entityId: r.id, meta: { name, products: r.products, updates } }]).catch(() => {});
    revalidatePath("/msc/sold");
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message || "Uygulanamadı" }; }
}
export async function revertTempChangeAction(id: string): Promise<R<{ restored: number; skipped: number; pubs: number }>> {
  const t = await tid();
  try {
    const uid = await currentUserId().catch(() => null);
    const r = await revertTempChange(t, id, uid ?? null);
    if (typeof r === "string") return { ok: false, error: r };
    await logAuditEvents(t, [{ userId: uid ?? null, action: "msc.temp_change.revert", entity: "msc_temp_change", entityId: id, meta: r }]).catch(() => {});
    revalidatePath("/msc/sold");
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message || "Geri alınamadı" }; }
}
export async function listTempChangesAction(): Promise<TempChangeRow[]> {
  return listTempChanges(await tid());
}
export async function listTempChangeItemsAction(id: string, page = 0, search = ""): Promise<{ total: number; rows: TempChangeItemRow[] }> {
  return listTempChangeItems(await tid(), id, { page, pageSize: 50, search });
}

/** Aktif değişikliği düzenle: kapsamdan çıkanlar geri alınır, değeri değişenler yeniden yazılır, yeni girenler uygulanır. */
export async function updateTempChangeAction(id: string, input: { name: string; scope: TempScope; updates: TempUpdate[] }): Promise<R<{ added: number; updated: number; removed: number; products: number; skippedOther: number; pubs: number }>> {
  const t = await tid();
  const updates = normalizeTempUpdates(input.updates ?? []);
  if (typeof updates === "string") return { ok: false, error: updates };
  const scope = cleanScope(input.scope);
  if (!scope.conditions.length) return { ok: false, error: "En az bir koşul olmalı." };
  const name = (input.name ?? "").trim().slice(0, 120) || `Geçici değişiklik ${new Date().toLocaleString("tr-TR")}`;
  try {
    const uid = await currentUserId().catch(() => null);
    const r = await updateTempChange(t, id, { name, scope, updates });
    if (typeof r === "string") return { ok: false, error: r };
    await logAuditEvents(t, [{ userId: uid ?? null, action: "msc.temp_change.update", entity: "msc_temp_change", entityId: id, meta: { name, updates, ...r } }]).catch(() => {});
    revalidatePath("/msc/sold");
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: (e as Error).message || "Kaydedilemedi" }; }
}
