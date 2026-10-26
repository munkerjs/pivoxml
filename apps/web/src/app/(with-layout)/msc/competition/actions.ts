"use server";
// Rekabet Analizi sunucu eylemleri: grid sayfası, grup detayı, eşleşme kararları, analiz başlatma ve ilerleme.
import {
  listCompetitionGroupsPage, competitionSummary, listAllMscIds, type MscFilters,
  searchPoolProducts, getPoolProduct, suggestEquivalents, addManualMatches, listManualMatches, getPriceTrends, listPendingPairs, pendingPairCounts, decidePairs,
  type PoolProductHit, type PriceTrend, type PendingPair, getCompetitionGroup, setCompetitionDecision, rejectMemberFromGroup, saveCompetitionSettings,
  type CompetitionSettings,
  type CompetitionGroupRow, type CompetitionFilters, type CompetitionSummary, type CompetitionMemberDetail, type CompetitionLinkDetail, type PendingMode,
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

export async function getCompetitionDetail(id: string): Promise<{ group: CompetitionGroupRow; members: CompetitionMemberDetail[]; links: CompetitionLinkDetail[]; trends: Record<string, PriceTrend> } | null> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(id)) return null;
  const d = await getCompetitionGroup(tid, id);
  if (!d) return null;
  const trends = await getPriceTrends(tid, d.members.map((m) => m.feedProductId), 30);
  return { ...d, trends: Object.fromEntries(trends) };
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

export async function startCompetitionAction(mode: "full" | "incremental"): Promise<{ ok: boolean; queued: boolean; deferred?: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, queued: false, error: "Oturum yok." };
  try {
    const r = await enqueueCompetition({ tenantId: tid, mode, trigger: "manual" });
    return { ok: true, queued: r.queued, deferred: r.deferred };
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

// ——— Manuel (muadil) eşleştirme ———

export async function searchPoolAction(q: string, opts: { excludeSupplierKey?: string | null; onlyMsc?: boolean } = {}): Promise<PoolProductHit[]> {
  const tid = await currentTenantId();
  if (!tid || !q.trim()) return [];
  return searchPoolProducts(tid, q, { excludeSupplierKey: opts.excludeSupplierKey && UUID.test(opts.excludeSupplierKey) ? opts.excludeSupplierKey : null, onlyMsc: opts.onlyMsc, limit: 40 });
}

export interface ManualCompare { base: PoolProductHit; matches: PoolProductHit[]; suggestions: (PoolProductHit & { sim: number })[]; trends: Record<string, PriceTrend> }

/** Temel ürün için: mevcut manuel eşleşmeleri + muadil önerileri + fiyat trendleri (anında karşılaştırma). */
export async function manualCompareAction(baseId: string): Promise<ManualCompare | null> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(baseId)) return null;
  const base = await getPoolProduct(tid, baseId);
  if (!base) return null;
  const [matches, suggestions] = await Promise.all([listManualMatches(tid, baseId), suggestEquivalents(tid, baseId, 20).catch(() => [])]);
  const linked = new Set(matches.map((m) => m.id));
  const trends = await getPriceTrends(tid, [baseId, ...matches.map((m) => m.id)], 30);
  return { base, matches, suggestions: suggestions.filter((x) => !linked.has(x.id)), trends: Object.fromEntries(trends) };
}

/** Seçilen ürünleri temel ürüne muadil olarak bağla; gruplar hemen (artımlı turla) güncellenir. */
export async function manualMatchAction(baseId: string, ids: string[]): Promise<{ ok: boolean; count?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(baseId)) return { ok: false, error: "Geçersiz istek." };
  const list = ids.filter((x) => UUID.test(x)).slice(0, 50);
  if (!list.length) return { ok: false, error: "Eşleştirilecek ürün seçin." };
  const count = await addManualMatches(tid, baseId, list);
  await enqueueCompetition({ tenantId: tid, mode: "incremental", trigger: "manual" }).catch(() => {});
  return { ok: true, count };
}

/** Manuel eşleşmeyi kaldır (çift reddedilir — bir daha önerilmez). */
export async function manualUnmatchAction(baseId: string, otherId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid || !UUID.test(baseId) || !UUID.test(otherId)) return { ok: false, error: "Geçersiz istek." };
  await setCompetitionDecision(tid, baseId, otherId, false);
  await enqueueCompetition({ tenantId: tid, mode: "incremental", trigger: "manual" }).catch(() => {});
  return { ok: true };
}

// ——— Toplu onay ekranı ———

export async function listPendingPairsAction(q: { pageIndex: number; pageSize: number; search?: string; mode?: PendingMode }): Promise<{ rows: PendingPair[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listPendingPairs(tid, { pageIndex: q.pageIndex, pageSize: Math.min(100, q.pageSize), search: q.search, mode: q.mode });
}
/** Onay listesi sayıları: bekleyen + AI'ın "aynı" / "farklı" dedikleri (gözden geçirilmemiş). */
export async function pendingCountsAction(): Promise<Record<PendingMode, number>> {
  const tid = await currentTenantId();
  return tid ? pendingPairCounts(tid) : { pending: 0, ai_yes: 0, ai_no: 0 };
}

export async function decidePairsAction(pairs: { a: string; b: string }[], same: boolean): Promise<{ ok: boolean; count?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const valid = pairs.filter((p) => UUID.test(p.a) && UUID.test(p.b) && p.a !== p.b).slice(0, 200);
  const count = await decidePairs(tid, valid, same);
  return { ok: true, count };
}

/** Kararlardan sonra grupları güncelle (artımlı tur — tam taramadan çok hızlı). */
export async function regroupAction(): Promise<{ ok: boolean; queued: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, queued: false };
  const r = await enqueueCompetition({ tenantId: tid, mode: "incremental", trigger: "manual" }).catch(() => ({ queued: false }));
  return { ok: true, queued: r.queued };
}
