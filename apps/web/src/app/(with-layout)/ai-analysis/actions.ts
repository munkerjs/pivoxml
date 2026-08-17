"use server";
import {
  createAnalysisRun, countUnanalyzedPoolProducts, listAnalysisRuns, getAnalysisRun,
  listAnalysisItemsPage, getAnalysisItemFacets,
  type AnalysisRunRow, type AnalysisItemRow, type OppMarginType,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueProductAnalysis } from "@/lib/aiAnalysis/queue";

export interface StartInput { limit: number; marginType: OppMarginType; marginValue: number }

export async function getUnanalyzedCount(): Promise<number> {
  const tid = await currentTenantId();
  if (!tid) return 0;
  return countUnanalyzedPoolProducts(tid, {});
}

export async function startAnalysis(input: StartInput): Promise<{ ok: boolean; runId?: string; total?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const avail = await countUnanalyzedPoolProducts(tid, {});
  if (avail === 0) return { ok: false, error: "Analiz edilecek işlenmemiş havuz ürünü yok." };
  const total = Math.min(avail, Math.max(1, Math.floor(input.limit)));
  const runId = await createAnalysisRun(tid, { trigger: "manual", scope: `Havuz · en iyi ${total.toLocaleString("tr-TR")}`, productCount: total });
  await enqueueProductAnalysis({ tenantId: tid, runId, limit: total, marginType: input.marginType, marginValue: input.marginValue });
  return { ok: true, runId, total };
}

export async function fetchAnalysisRuns(): Promise<AnalysisRunRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listAnalysisRuns(tid, 30);
}

export async function getRunStatus(runId: string): Promise<AnalysisRunRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getAnalysisRun(tid, runId);
}

export interface ItemFilters { verdict?: string; category?: string; brand?: string }
export async function fetchAnalysisItems(runId: string, q: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }, filters: ItemFilters): Promise<{ rows: AnalysisItemRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid || !runId) return { rows: [], total: 0 };
  return listAnalysisItemsPage(tid, {
    runId, pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined,
    verdict: filters.verdict || undefined, category: filters.category || undefined, brand: filters.brand || undefined,
  });
}

export async function fetchAnalysisFacets(runId: string): Promise<{ categories: string[]; brands: string[] }> {
  const tid = await currentTenantId();
  if (!tid || !runId) return { categories: [], brands: [] };
  return getAnalysisItemFacets(tid, runId);
}
