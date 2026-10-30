"use server";
// Ürün detayı > Uyumlu Ürünler: kartın uyumlu ürünlerini doğrudan buradan ekle / kaldır. "İki yönlü" seçiliyse seçilen her
// üründe de bu kart uyumlu olarak atanır (yazıcıya kartuş tanımlanınca kartuşun sayfasında da yazıcı görünür). Değişiklik
// ilgili ürünlerin yayında olduğu sitelere hemen yazılır (Pivomart `_pm_related`).
import { decideCompatGroup, listCompatForCard, logAuditEvents, rejectCompatItem, upsertManualCompatGroup } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { KIND_META, type CompatKind } from "@/lib/compat/engine";
import { pushCompatAnchors, type CompatPushResult } from "@/lib/compat/push";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const pushOf = async (tid: string, ids: string[]): Promise<CompatPushResult> =>
  pushCompatAnchors(tid, ids).catch((e: Error) => ({ anchors: ids.length, sites: 0, written: 0, unchanged: 0, failed: 1, errors: [e.message] }));

export async function fetchCardCompat(mscId: string) {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listCompatForCard(tid, mscId);
}

/** Bu karta uyumlu ürün ekle. twoWay = seçilen her ürüne de bu kartı ters başlıkla uyumlu olarak ata. */
export async function addCardCompat(mscId: string, d: { kind: string; label?: string; reverseLabel?: string; targetIds: string[]; twoWay: boolean }): Promise<{ ok: boolean; error?: string; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!(d.kind in KIND_META)) return { ok: false, error: "Geçersiz tür." };
  const targets = [...new Set(d.targetIds)].filter((t) => t !== mscId);
  if (!isUuid(mscId) || !targets.length || targets.some((t) => !isUuid(t)) || targets.length > 200) return { ok: false, error: "En az bir uyumlu ürün seçin." };
  const meta = KIND_META[d.kind as CompatKind];
  const label = d.label?.trim() || meta.label, reverseLabel = d.reverseLabel?.trim() || meta.reverseLabel;
  const uid = await currentUserId().catch(() => null);
  try {
    // Var olan grubun başlıkları korunur; yeni grup verilen başlıklarla açılır. Grup onaylı olur (yalnız onaylı ürünler siteye gider).
    await upsertManualCompatGroup(tid, { anchorId: mscId, kind: d.kind, label, reverseLabel, targetIds: targets, userId: uid, approveGroup: true, setLabels: false });
    if (d.twoWay) {
      for (const t of targets) {
        await upsertManualCompatGroup(tid, { anchorId: t, kind: d.kind, label: reverseLabel, reverseLabel: label, targetIds: [mscId], userId: uid, approveGroup: true, setLabels: false });
      }
    }
  } catch (e) { return { ok: false, error: (e as Error).message }; }
  await logAuditEvents(tid, [{ userId: uid, action: "msc.compat", entity: "msc", entityId: mscId,
    meta: { note: `Uyumlu ürün eklendi: ${targets.length} ürün${d.twoWay ? " (iki yönlü — seçilen ürünlere de bu ürün atandı)" : ""}` } }]).catch(() => {});
  return { ok: true, push: await pushOf(tid, d.twoWay ? [mscId, ...targets] : [mscId]) };
}

/**
 * İlişkiyi kaldır. row.role = "anchor" → bu kartın grubundan hedefi çıkar; "target" → başka kartın grubundaki bu kartı çıkar.
 * twoWay = karşı yöndeki eşleniği de çıkar (ör. yazıcıdan kartuşu çıkarınca kartuşun grubundan yazıcı da çıkar).
 */
export async function removeCardCompat(mscId: string, d: { groupId: string; role: "anchor" | "target"; kind: string; otherId: string; twoWay: boolean }): Promise<{ ok: boolean; error?: string; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (![mscId, d.groupId, d.otherId].every(isUuid)) return { ok: false, error: "Geçersiz istek." };
  const uid = await currentUserId().catch(() => null);
  const target = d.role === "anchor" ? d.otherId : mscId;
  const r = await decideCompatGroup(tid, d.groupId, { items: [{ targetId: target, status: "rejected" }], userId: uid });
  if (!r) return { ok: false, error: "İlişki bulunamadı." };
  // Karşı yön: bu kart anchor ise hedefin grubundaki bu kart; hedefse bu kartın grubundaki karşı ürün.
  if (d.twoWay) {
    if (d.role === "anchor") await rejectCompatItem(tid, { anchorId: d.otherId, kind: d.kind, targetId: mscId });
    else await rejectCompatItem(tid, { anchorId: mscId, kind: d.kind, targetId: d.otherId });
  }
  await logAuditEvents(tid, [{ userId: uid, action: "msc.compat", entity: "msc", entityId: mscId, meta: { note: `Uyumlu ürün ilişkisi kaldırıldı${d.twoWay ? " (iki yönlü)" : ""}` } }]).catch(() => {});
  return { ok: true, push: await pushOf(tid, [mscId, d.otherId]) };
}
