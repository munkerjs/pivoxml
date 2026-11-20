"use server";
import { listAuditPage, getAuditActionFacets, deleteAuditLogs, type AuditRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { undoAuditEntries as undoAuditEntriesImpl, type UndoResult } from "../../msc/actions";

export interface AuditQuery {
  pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string;
  action?: string; dateFrom?: string; dateTo?: string;
}

export async function fetchAuditPage(q: AuditQuery): Promise<{ rows: AuditRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listAuditPage(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize,
    search: q.globalFilter || undefined,
    action: q.action || undefined,
    dateFrom: q.dateFrom ? new Date(q.dateFrom) : undefined,
    dateTo: q.dateTo ? new Date(q.dateTo + "T23:59:59") : undefined,
  });
}

export async function auditActionFacets(): Promise<string[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return getAuditActionFacets(tid);
}

export async function deleteAuditAction(ids: string[]): Promise<{ ok: boolean; deleted?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  try { const deleted = await deleteAuditLogs(tid, ids); return { ok: true, deleted }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Tek / toplu geri al (mantık msc/actions.ts undoAuditEntries'de). */
export async function undoAuditEntries(ids: string[]): Promise<UndoResult> {
  return undoAuditEntriesImpl(ids);
}
