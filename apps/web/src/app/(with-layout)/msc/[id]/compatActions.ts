"use server";
// Ürün detayı > Uyumlu Ürünler: kartın uyumlu ürünlerini doğrudan buradan ekle / kaldır. "İki yönlü" seçiliyse seçilen her
// üründe de bu kart uyumlu olarak atanır (yazıcıya kartuş tanımlanınca kartuşun sayfasında da yazıcı görünür). Değişiklik
// ilgili ürünlerin yayında olduğu sitelere yazılır (Pivomart `_pm_related`); ekleme/kopyalamada `push:false` → yalnız kaydedilir,
// gönderim Ürünler > Uyumlu Ürünler > "Sitelere gönder" ile (grup bayat işaretli kalır).
import { decideCompatGroup, listCompatForCard, listCompatGroupsByAnchors, logAuditEvents, rejectCompatItem, upsertManualCompatGroup } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { KIND_META, type CompatKind } from "@/lib/compat/engine";

// Tür: kural türleri (KIND_META) ya da yapay zeka eşleştirmesinin açtığı türler ("ai-<slug>"; başlıklar gruptan gelir).
const validKind = (k: string) => k in KIND_META || /^ai-[a-z0-9_-]{1,37}$/.test(k);
const metaOf = (k: string) => KIND_META[k as CompatKind] ?? { label: "Uyumlu ürünler", reverseLabel: "Uyumlu cihazlar" };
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
export async function addCardCompat(mscId: string, d: { kind: string; label?: string; reverseLabel?: string; targetIds: string[]; twoWay: boolean; push?: boolean }): Promise<{ ok: boolean; error?: string; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!validKind(d.kind)) return { ok: false, error: "Geçersiz tür." };
  const targets = [...new Set(d.targetIds)].filter((t) => t !== mscId);
  if (!isUuid(mscId) || !targets.length || targets.some((t) => !isUuid(t)) || targets.length > 200) return { ok: false, error: "En az bir uyumlu ürün seçin." };
  const meta = metaOf(d.kind);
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
  if (d.push === false) return { ok: true };
  return { ok: true, push: await pushOf(tid, d.twoWay ? [mscId, ...targets] : [mscId]) };
}

/**
 * "Bu ürüne eklediklerimi şu ürünlere de ekle". role="anchor": bu kartın (tür) grubundaki seçili ürünler her hedef karta
 * uyumlu olarak eklenir (ör. laminasyon makinesinin filmleri → diğer makinelere). role="target": bu kartın atandığı
 * ürünlere (ör. filmin uyduğu makineler) hedef kartlar da eklenir (ör. aynı boydaki başka film). twoWay = ters yön de yazılır.
 * Var olan grupların başlıkları korunur; yeni gruplar kaynak grubun başlıklarıyla açılır.
 */
export async function copyCardCompat(mscId: string, d: { role: "anchor" | "target"; kind: string; otherIds: string[]; destIds: string[]; twoWay: boolean; push: boolean }): Promise<{ ok: boolean; error?: string; dests?: number; links?: number; push?: CompatPushResult }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!validKind(d.kind)) return { ok: false, error: "Geçersiz tür." };
  const others = [...new Set(d.otherIds)], dests = [...new Set(d.destIds)].filter((x) => x !== mscId);
  if (!isUuid(mscId) || ![...others, ...dests].every(isUuid)) return { ok: false, error: "Geçersiz ürün seçimi." };
  if (!others.length) return { ok: false, error: "Kopyalanacak en az bir uyumlu ürün seçin." };
  if (!dests.length) return { ok: false, error: "En az bir hedef ürün seçin." };
  if (dests.length > 100 || others.length > 200) return { ok: false, error: "Tek seferde en fazla 100 hedef ürün / 200 uyumlu ürün." };
  const meta = metaOf(d.kind);
  const uid = await currentUserId().catch(() => null);
  const touched = new Set<string>();
  let links = 0;
  try {
    if (d.role === "anchor") {
      // Kaynak: bu kartın grubu; yalnız grupta reddedilmemiş kalemler kopyalanır.
      const [src] = await listCompatGroupsByAnchors(tid, [mscId], d.kind);
      if (!src) return { ok: false, error: "Kaynak grup bulunamadı." };
      const items = others.filter((o) => src.targetIds.includes(o));
      if (!items.length) return { ok: false, error: "Seçilen ürünler bu grupta yok." };
      for (const dest of dests) {
        const t = items.filter((x) => x !== dest);
        if (!t.length) continue;
        await upsertManualCompatGroup(tid, { anchorId: dest, kind: d.kind, label: src.label, reverseLabel: src.reverseLabel, targetIds: t, userId: uid, approveGroup: true, setLabels: false });
        touched.add(dest); links += t.length;
        if (d.twoWay) for (const x of t) {
          await upsertManualCompatGroup(tid, { anchorId: x, kind: d.kind, label: src.reverseLabel, reverseLabel: src.label, targetIds: [dest], userId: uid, approveGroup: true, setLabels: false });
          touched.add(x);
        }
      }
    } else {
      // Kaynak: bu kartın hedef olduğu gruplar (seçili cihazlar) — hedef kartlar o gruplara eklenir.
      const groups = (await listCompatGroupsByAnchors(tid, others, d.kind)).filter((g) => g.targetIds.includes(mscId) && g.status !== "rejected");
      if (!groups.length) return { ok: false, error: "Seçilen ürünlerde bu ürün uyumlu olarak tanımlı değil." };
      for (const g of groups) {
        const t = dests.filter((x) => x !== g.anchorMscId);
        if (!t.length) continue;
        await upsertManualCompatGroup(tid, { anchorId: g.anchorMscId, kind: d.kind, label: g.label, reverseLabel: g.reverseLabel, targetIds: t, userId: uid, approveGroup: true, setLabels: false });
        touched.add(g.anchorMscId); links += t.length;
      }
      if (d.twoWay) {
        const first = groups[0];
        for (const dest of dests) {
          const t = groups.map((g) => g.anchorMscId).filter((x) => x !== dest);
          if (!t.length) continue;
          await upsertManualCompatGroup(tid, { anchorId: dest, kind: d.kind, label: first?.reverseLabel || meta.reverseLabel, reverseLabel: first?.label || meta.label, targetIds: t, userId: uid, approveGroup: true, setLabels: false });
          touched.add(dest);
        }
      }
    }
  } catch (e) { return { ok: false, error: (e as Error).message }; }
  await logAuditEvents(tid, [{ userId: uid, action: "msc.compat", entity: "msc", entityId: mscId,
    meta: { note: `Uyumlu ürünler kopyalandı: ${dests.length} ürüne ${links} bağlantı${d.twoWay ? " (iki yönlü)" : ""}` } }]).catch(() => {});
  if (!d.push) return { ok: true, dests: dests.length, links };
  return { ok: true, dests: dests.length, links, push: await pushOf(tid, [...touched]) };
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
