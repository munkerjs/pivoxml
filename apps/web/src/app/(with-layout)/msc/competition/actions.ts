"use server";
// Rekabet Analizi sunucu eylemleri: grid sayfası, grup detayı, eşleşme kararları, analiz başlatma ve ilerleme.
import {
  listCompetitionGroupsPage, competitionSummary, listAllMscIds, type MscFilters, getCompetitionGroup, setCompetitionDecision, rejectMemberFromGroup, saveCompetitionSettings,
  type CompetitionSettings,
  type CompetitionGroupRow, type CompetitionFilters, type CompetitionSummary, type CompetitionMemberDetail, type CompetitionLinkDetail,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";
import { enqueueCompetition, readCompetitionProgress, type CompetitionProgress } from "@/lib/competition/queue";

const UUID = /^[0-9a-f-]{36}$/i;

/** mscFilters: Yayınlanan Ürünler filtre paneli (kart filtreleri) — doluysa yalnız eşleşen kartlara bağlı gruplar. */
export async function fetchCompetitionPage(q: DataGridQuery, filters: CompetitionFilters, mscFilters?: MscFilters): Promise<{ rows: CompetitionGroupRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const active = mscFilters && Object.values(mscFilters).some((v) => v !== undefined && v !== "" && v !== false);
  const mscIds = active ? await listAllMscIds(tid, mscFilters) : undefined;
  return listCompetitionGroupsPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0] }, { ...filters, search: q.globalFilter || filters.search, mscIds });
}

export async function getCompetitionSummaryAction(): Promise<CompetitionSummary | null> {
  const tid = await currentTenantId();
  return tid ? competitionSummary(tid) : null;
}

export async function getCompetitionDetail(id: string): Promise<{ group: CompetitionGroupRow; members: CompetitionMemberDetail[]; links: CompetitionLinkDetail[] } | null> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(id)) return null;
  return getCompetitionGroup(tid, id);
}

/** Kullanıcı kararı: iki üye aynı ürün (true) / farklı (false). Grup bir sonraki analizde yeniden kurulur. */
export async function decidePairAction(a: string, b: string, same: boolean): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(a) || !UUID.test(b) || a === b) return { ok: false, error: "Geçersiz istek." };
  await setCompetitionDecision(tid, a, b, same);
  return { ok: true };
}

/** "Bu ürün bu grupta değil": üyenin gruptaki herkesle eşleşmesini reddet ve gruptan çıkar. */
export async function removeMemberAction(groupId: string, feedProductId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(groupId) || !UUID.test(feedProductId)) return { ok: false, error: "Geçersiz istek." };
  await rejectMemberFromGroup(tid, groupId, feedProductId);
  return { ok: true };
}

export async function startCompetitionAction(mode: "full" | "incremental"): Promise<{ ok: boolean; queued: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, queued: false, error: "Oturum yok." };
  try {
    const r = await enqueueCompetition({ tenantId: tid, mode, trigger: "manual" });
    return { ok: true, queued: r.queued };
  } catch (e) { return { ok: false, queued: false, error: (e as Error).message.slice(0, 200) }; }
}

export async function getCompetitionProgressAction(): Promise<CompetitionProgress | null> {
  const tid = await currentTenantId();
  return tid ? readCompetitionProgress(tid) : null;
}

export async function saveCompetitionSettingsAction(patch: Partial<CompetitionSettings>): Promise<{ ok: boolean; settings?: CompetitionSettings; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, settings: await saveCompetitionSettings(tid, patch) }; }
  catch (e) { return { ok: false, error: (e as Error).message.slice(0, 200) }; }
}
