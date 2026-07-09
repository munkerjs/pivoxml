import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type SyncLogAction = "price-stock" | "publish" | "stock-zero" | "unpublish" | "link" | "error";
export type SyncLogSource = "feed-sync" | "manual" | "publish" | "adopt" | "reprice";
export interface SyncLogInput {
  channelId: string; mscId?: string | null; sku: string; action: SyncLogAction;
  salePrice?: number | null; quantity?: number | null; batchId?: string | null;
  source?: SyncLogSource; note?: string | null;
}
export interface SyncLogRow {
  id: string; channelId: string; mscId: string | null; sku: string; action: string;
  salePrice: string | null; quantity: number | null; batchId: string | null;
  source: string; note: string | null; createdAt: Date;
}

/** Senkron kayıtlarını topluca yazar (best-effort — log hatası akışı bozmasın diye çağıran catch'ler). */
export async function insertSyncLogs(tenantId: string, logs: SyncLogInput[]): Promise<void> {
  if (logs.length === 0) return;
  await withTenant(tenantId, (tx) => tx.insert(schema.channelSyncLogs).values(logs.map((l) => ({
    tenantId, channelId: l.channelId, mscId: l.mscId ?? null, sku: l.sku, action: l.action,
    salePrice: l.salePrice != null ? String(l.salePrice) : null, quantity: l.quantity ?? null,
    batchId: l.batchId ?? null, source: l.source ?? "manual", note: l.note ?? null,
  }))));
}

export interface SyncLogFilter { action?: string; source?: string; search?: string }

/** Bir kanalın senkron geçmişi (en yeni önce) — filtreli + sayfalı (DataGrid). */
export async function listSyncLogsPage(tenantId: string, channelId: string, pageIndex: number, pageSize: number, filter?: SyncLogFilter): Promise<{ rows: SyncLogRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.channelSyncLogs;
    const conds = [eq(c.channelId, channelId)];
    if (filter?.action) conds.push(eq(c.action, filter.action));
    if (filter?.source) conds.push(eq(c.source, filter.source));
    if (filter?.search) conds.push(or(ilike(c.sku, `%${filter.search}%`), ilike(c.note, `%${filter.search}%`))!);
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(c).where(where);
    const rows = await tx.select({
      id: c.id, channelId: c.channelId, mscId: c.mscId, sku: c.sku, action: c.action,
      salePrice: c.salePrice, quantity: c.quantity, batchId: c.batchId,
      source: c.source, note: c.note, createdAt: c.createdAt,
    }).from(c).where(where).orderBy(desc(c.createdAt))
      .limit(pageSize).offset(pageIndex * pageSize);
    return { rows: rows as SyncLogRow[], total: Number(total) };
  });
}

/** Seçili senkron kayıtlarını siler. */
export async function deleteSyncLogs(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, (tx) => tx.delete(schema.channelSyncLogs).where(inArray(schema.channelSyncLogs.id, ids)));
}

/** Bir kanalın TÜM senkron geçmişini temizler. */
export async function clearSyncLogs(tenantId: string, channelId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.channelSyncLogs).where(eq(schema.channelSyncLogs.channelId, channelId));
    await tx.delete(schema.channelSyncLogs).where(eq(schema.channelSyncLogs.channelId, channelId));
    return Number(total);
  });
}
