"use server";
// Pazaryeri mağaza aynası (tüm ürünler) — panel okuma + "Yenile". Pazaryerine yazmaz.
import { getMpStoreSync, getMpStoreSummary, listMpStoreGrid, type MpStoreFilter, type MpStoreRow, type MpStoreSummary, type MpStoreSyncState } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { refreshMpStore } from "@/lib/marketplace/storeMirror";
import type { DataGridQuery } from "@/components/Common/DataGrid";

const STALE_MS = 30 * 60_000;

export interface MpStoreOverview { sync: MpStoreSyncState | null; summary: MpStoreSummary & { brands: string[]; categories: string[] } }

export async function getMpStoreOverview(channelId: string): Promise<MpStoreOverview | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const [sync, summary] = [await getMpStoreSync(tid, channelId), await getMpStoreSummary(tid, channelId)];
  return { sync, summary };
}

export async function listMpStoreGridAction(channelId: string, q: DataGridQuery, filter: MpStoreFilter): Promise<{ rows: MpStoreRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listMpStoreGrid(tid, channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter, sort: q.sorting[0], filter });
}

/** Tazelemeyi ARKA PLANDA başlatır (2.500 ürün ≈ 30 sn); istemci durumu getMpStoreOverview ile izler.
 *  force=false → yalnız liste 30 dk'dan eskiyse (sayfa açılışında kendiliğinden tazeleme). */
export async function refreshMpStoreAction(channelId: string, force = true): Promise<{ ok: boolean; started: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, started: false, error: "Oturum yok." };
  const s = await getMpStoreSync(tid, channelId);
  if (s?.runningSince && Date.now() - Date.parse(s.runningSince) < 15 * 60_000) return { ok: true, started: false };
  if (!force && s?.syncedAt && Date.now() - Date.parse(s.syncedAt) < STALE_MS) return { ok: true, started: false };
  void refreshMpStore(tid, channelId).catch(() => {});
  return { ok: true, started: true };
}
