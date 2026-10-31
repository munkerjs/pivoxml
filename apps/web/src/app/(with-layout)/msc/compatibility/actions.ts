"use server";
// Ürünler > Uyumlu Ürünler: motor önerileri (yenile), onay/ret, elle grup, siteye gönderim (Pivomart `_pm_related`).
import {
  listCompatSourceCards, saveCompatSuggestions, listCompatGroups, getCompatGroup, decideCompatGroup, upsertManualCompatGroup,
  listCompatAnchorsForPush, logAuditEvents, type CompatGroupDetail, type CompatGroupRow, type CompatListQuery, type CompatStatus,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { KIND_META, suggestCompat, type CompatKind } from "@/lib/compat/engine";
import { pushCompatAnchors, type CompatPushResult } from "@/lib/compat/push";

const isKind = (k: string): k is CompatKind => k in KIND_META;
// Yapay zeka eşleştirmesinin açtığı türler ("ai-<slug>"): yalnız var olan gruba ürün eklerken geçerli (başlıklar gruptan).
const isAiKind = (k: string) => /^ai-[a-z0-9_-]{1,37}$/.test(k);
const STATUSES = new Set<CompatStatus>(["suggested", "approved", "rejected"]);
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Motoru tüm katalogda çalıştır; önerileri kaydet (verilen kararlar korunur). */
export async function refreshCompatSuggestions(): Promise<{ ok: boolean; error?: string; groups?: number; newGroups?: number; newItems?: number; removed?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const cards = await listCompatSourceCards(tid);
    const sugg = suggestCompat(cards).map((s) => ({ anchorId: s.anchorId, kind: s.kind, label: KIND_META[s.kind].label, reverseLabel: KIND_META[s.kind].reverseLabel, items: s.items }));
    const r = await saveCompatSuggestions(tid, sugg);
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function fetchCompatGroups(q: CompatListQuery): Promise<{ rows: CompatGroupRow[]; total: number; counts: Record<string, number> }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0, counts: {} };
  return listCompatGroups(tid, q);
}

export async function fetchCompatGroup(id: string): Promise<CompatGroupDetail | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getCompatGroup(tid, id);
}

/** Karar kaydet; onay/ret/başlık değişikliği ilgili ürünün sitelerine HEMEN yazılır (ret = PivoXML grubunu siteden kaldır). */
export async function saveCompatDecision(id: string, d: { status?: CompatStatus; label?: string; reverseLabel?: string; items?: { targetId: string; status: CompatStatus }[] }): Promise<{ ok: boolean; error?: string; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!isUuid(id) || (d.status && !STATUSES.has(d.status)) || (d.items ?? []).some((i) => !isUuid(i.targetId) || !STATUSES.has(i.status))) return { ok: false, error: "Geçersiz istek." };
  const uid = await currentUserId().catch(() => null);
  const r = await decideCompatGroup(tid, id, { ...d, userId: uid });
  if (!r) return { ok: false, error: "Grup bulunamadı." };
  await logAuditEvents(tid, [{ userId: uid, action: "msc.compat", entity: "msc", entityId: r.anchorMscId,
    meta: { note: `Uyumlu ürünler: ${d.status === "approved" ? "onaylandı" : d.status === "rejected" ? "reddedildi" : "güncellendi"}${d.items?.length ? ` (${d.items.length} ürün kararı)` : ""}` } }]).catch(() => {});
  const push = await pushCompatAnchors(tid, [r.anchorMscId]).catch((e: Error) => ({ anchors: 1, sites: 0, written: 0, unchanged: 0, failed: 1, errors: [e.message] }));
  return { ok: true, push };
}

/** Elle grup oluştur / var olana ürün ekle (onaylı); siteye hemen yazılır. */
/** `addToExisting`: var olan gruba ürün ekleme (grubun onay durumu ve başlıkları değişmez). */
export async function createManualCompat(d: { anchorId: string; kind: string; label?: string; reverseLabel?: string; targetIds: string[]; addToExisting?: boolean }): Promise<{ ok: boolean; error?: string; id?: string; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!isKind(d.kind) && !(d.addToExisting && isAiKind(d.kind))) return { ok: false, error: "Geçersiz tür." };
  if (!d.targetIds.length) return { ok: false, error: "En az bir uyumlu ürün seçin." };
  if (!isUuid(d.anchorId) || d.targetIds.some((t) => !isUuid(t)) || d.targetIds.length > 200) return { ok: false, error: "Geçersiz ürün seçimi." };
  const meta = KIND_META[d.kind as CompatKind] ?? { label: "Uyumlu ürünler", reverseLabel: "Uyumlu cihazlar" };
  const uid = await currentUserId().catch(() => null);
  let id: string;
  try {
    ({ id } = await upsertManualCompatGroup(tid, {
      anchorId: d.anchorId, kind: d.kind, label: d.label?.trim() || meta.label, reverseLabel: d.reverseLabel?.trim() || meta.reverseLabel,
      targetIds: d.targetIds, userId: uid, approveGroup: !d.addToExisting, setLabels: !d.addToExisting,
    }));
  } catch (e) { return { ok: false, error: (e as Error).message }; }
  const push = await pushCompatAnchors(tid, [d.anchorId]).catch((e: Error) => ({ anchors: 1, sites: 0, written: 0, unchanged: 0, failed: 1, errors: [e.message] }));
  return { ok: true, id, push };
}

/** Onaylı tüm grupları (ve kaldırılması gereken eski gönderimleri) sitelere yaz. onlyStale = yalnız değişenler/hatalılar. */
export async function pushAllCompat(onlyStale = true): Promise<{ ok: boolean; error?: string; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const anchors = await listCompatAnchorsForPush(tid, onlyStale);
  if (!anchors.length) return { ok: true, push: { anchors: 0, sites: 0, written: 0, unchanged: 0, failed: 0, errors: [] } };
  const push = await pushCompatAnchors(tid, anchors, { exclusive: true });
  if (push.busy) return { ok: false, error: "Gönderim zaten sürüyor — bitince sonuç listede görünür." };
  return { ok: true, push };
}
