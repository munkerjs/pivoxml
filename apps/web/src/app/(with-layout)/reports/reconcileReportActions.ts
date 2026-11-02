"use server";
import { logAuditEvents } from "@velocity/db";
import { currentUserId as _uidForAudit } from "@/lib/tenant";
import { listReconcileItemsForTenant, getReconcileScanDates, listChannelsPage, bulkBumpMscMargin, getReconcileItemsMeta, type ReconcileItemRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { adoptSiteOnly } from "../channels/[id]/reconcileActions";
import { syncManyPublished } from "@/lib/msc/publishCore";
import type { DataGridQuery } from "@/components/Common/DataGrid";

/** Devralma taramasından türetilen raporlar: sitede-var-havuzda-yok / zararına-satılan (tüm siteler). */
export async function fetchReconcileReport(q: DataGridQuery, kind: "siteonly" | "loss", channelId?: string): Promise<{ rows: ReconcileItemRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listReconcileItemsForTenant(tid,
    { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] },
    // Havuzda olmayanlar: zaten manuel karta çevrilmişleri (artık sistemden yönetiliyor) ve pazaryeri taramasını gösterme.
    { ...(kind === "siteonly" ? { onlySiteOnly: true, notAdopted: true } : { onlyLoss: true }), siteChannelsOnly: true, channelId: channelId || undefined });
}

/** Rapor verisi devralma taramasının anlık görüntüsüdür → kanal başına son tarama zamanı (ekranda "son tarama" bilgisi). */
export async function getReportScanDates(): Promise<{ channelName: string; scannedAt: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return (await getReconcileScanDates(tid)).map((r) => ({ channelName: r.channelName, scannedAt: r.scannedAt.toISOString() }));
}

/** Rapor filtresindeki Site açılır listesi (yalnız site kanalları). */
export async function listReportSiteChannels(): Promise<{ id: string; name: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200, kind: "site" });
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

/** Madde 8: Havuzda olmayan seçili site ürünlerini (tarama satırı id'leri) manuel ürün kartına çevirir — kanala göre gruplu. */
export async function bulkAdoptReportSiteOnly(itemIds: string[]): Promise<{ ok: boolean; created?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = [...new Set(itemIds.filter(Boolean))];
  if (ids.length === 0) return { ok: true, created: 0 };
  try {
    const meta = await getReconcileItemsMeta(tid, ids);
    const byChannel = new Map<string, string[]>();
    for (const m of meta) { const a = byChannel.get(m.channelId) ?? []; a.push(m.id); byChannel.set(m.channelId, a); }
    let created = 0;
    for (const [channelId, chIds] of byChannel) {
      const r = await adoptSiteOnly(channelId, { ids: chIds }, { brand: "", category: "", unit: "", vat: "" });
      if (r.ok) created += r.created ?? 0;
    }
    return { ok: true, created };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Madde 9: Zararına satılan seçili ürünlerin (tarama satırı id'leri) — devralınmış olanların kâr marjını topluca artırır + resync. */
export async function bulkIncreaseMargin(itemIds: string[], addPct: number): Promise<{ ok: boolean; updated?: number; skipped?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = [...new Set(itemIds.filter(Boolean))];
  if (ids.length === 0) return { ok: false, error: "Ürün seçilmedi." };
  if (!(addPct > 0)) return { ok: false, error: "Geçerli bir artış yüzdesi girin." };
  try {
    const meta = await getReconcileItemsMeta(tid, ids);
    const mscIds = [...new Set(meta.map((m) => m.adoptedMscId).filter((x): x is string => !!x))];
    if (mscIds.length === 0) return { ok: false, error: "Seçili satırların hiçbiri devralınmamış. Marj yalnız ürün kartına (MSC) çevrilmiş satırlar için ayarlanabilir — önce 'Manuel'e Al'." };
    const r = await bulkBumpMscMargin(tid, mscIds, addPct);
    try { const uid = await _uidForAudit(); await logAuditEvents(tid, mscIds.map((id) => ({ userId: uid, action: "msc.margin-bulk", entity: "msc", entityId: id, meta: { note: `Toplu marj güncellemesi: +%${addPct}` } }))); } catch { /* yut */ }
    await syncManyPublished(tid, mscIds, "manual").catch(() => {}); // yeni fiyatı kanallara gönder
    return { ok: true, updated: r.updated, skipped: ids.length - mscIds.length };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
