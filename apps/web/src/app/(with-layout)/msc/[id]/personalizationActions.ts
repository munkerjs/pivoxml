"use server";
// Kart > Kişiselleştirme: ayarı oku / kaydet. Kayıt değiştiyse yayındaki Woo ürünleri senkron sırasına girer.
import { getMscPersonalization, setMscPersonalization, logAuditEvents } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { normalizePersonalization, type MscPersonalization } from "@/lib/personalization/schema";

export async function getPersonalizationAction(mscId: string): Promise<MscPersonalization | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return normalizePersonalization(await getMscPersonalization(tid, mscId));
}

export async function savePersonalizationAction(mscId: string, raw: unknown): Promise<{ ok: boolean; error?: string; config?: MscPersonalization | null; queued?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const cfg = normalizePersonalization(raw);
    const queued = await setMscPersonalization(tid, mscId, cfg);
    if (queued < 0) return { ok: false, error: "Ürün bulunamadı." };
    const uid = await currentUserId().catch(() => null);
    await logAuditEvents(tid, [{ userId: uid, action: "msc.personalization", entity: "msc", entityId: mscId, meta: { fields: cfg?.fields.length ?? 0, enabled: cfg?.enabled ?? false } }]).catch(() => {});
    return { ok: true, config: cfg, queued };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Kaydedilemedi." };
  }
}
