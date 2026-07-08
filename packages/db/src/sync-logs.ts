import { count, desc, eq } from "drizzle-orm";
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

/** Bir kanalın senkron geçmişi (en yeni önce). */
export async function listSyncLogsPage(tenantId: string, channelId: string, pageIndex: number, pageSize: number): Promise<{ rows: SyncLogRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.channelSyncLogs;
    const [{ value: total }] = await tx.select({ value: count() }).from(c).where(eq(c.channelId, channelId));
    const rows = await tx.select({
      id: c.id, channelId: c.channelId, mscId: c.mscId, sku: c.sku, action: c.action,
      salePrice: c.salePrice, quantity: c.quantity, batchId: c.batchId,
      source: c.source, note: c.note, createdAt: c.createdAt,
    }).from(c).where(eq(c.channelId, channelId)).orderBy(desc(c.createdAt))
      .limit(pageSize).offset(pageIndex * pageSize);
    return { rows: rows as SyncLogRow[], total: Number(total) };
  });
}
