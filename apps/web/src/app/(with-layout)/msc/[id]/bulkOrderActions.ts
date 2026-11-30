"use server";
// Kart > Toplu & Kurumsal Sipariş: ürün bazında kart ayarı (oku/kaydet). Değişince Woo yayınları sıraya girer (_pm_bulk).
import { getMscBulkOrder, setMscBulkOrder, logAuditEvents } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { normalizeBulkOrder, bulkOrderUrlError, type BulkOrder } from "@/lib/bulkOrder/schema";

export async function getBulkOrderAction(mscId: string): Promise<BulkOrder | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return normalizeBulkOrder(await getMscBulkOrder(tid, mscId));
}

export async function saveBulkOrderAction(mscId: string, raw: unknown): Promise<{ ok: boolean; error?: string; config?: BulkOrder | null; queued?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const urlErr = bulkOrderUrlError(String((raw as { url?: unknown } | null)?.url ?? ""));
  if (urlErr) return { ok: false, error: urlErr };
  try {
    const cfg = normalizeBulkOrder(raw);
    const queued = await setMscBulkOrder(tid, mscId, cfg);
    if (queued < 0) return { ok: false, error: "Ürün bulunamadı." };
    const uid = await currentUserId().catch(() => null);
    await logAuditEvents(tid, [{ userId: uid, action: "msc.bulk_order", entity: "msc", entityId: mscId, meta: { mode: cfg?.mode ?? "default" } }]).catch(() => {});
    return { ok: true, config: cfg, queued };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Kaydedilemedi." };
  }
}
