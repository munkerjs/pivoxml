import { and, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";

export type SyncLogAction = "price-stock" | "publish" | "stock-zero" | "unpublish" | "link" | "error" | "auto-price" | "qna" | "claim";
export type SyncLogSource = "feed-sync" | "manual" | "publish" | "adopt" | "reprice" | "site-check";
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

export interface SyncLogFilter { action?: string; source?: string; search?: string; feedId?: string; channelId?: string; note?: string; priceMin?: number; priceMax?: number }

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

export interface ChannelSyncFeedRow {
  id: string; createdAt: Date; action: string; source: string; sku: string;
  salePrice: string | null; quantity: number | null; note: string | null;
  channelId: string; channelName: string | null; channelType: string | null;
  mscId: string | null; mscName: string | null; mscImage: string | null;
}

/**
 * "Güncelleme Sırası": TÜM kanallardaki son gönderimler (en yeni önce) — ürün adı/görseli ve kanal adıyla.
 * Kanal-bazlı listSyncLogsPage'den farkı: tenant geneli + join'li (canlı akış ekranı için).
 * NOT: fiyat/stok değişmeyen ürün siteye hiç gönderilmez (alreadySynced) → burada da görünmez; bu doğru davranıştır.
 */
export async function listChannelSyncFeed(tenantId: string, q: { pageIndex: number; pageSize: number; filter?: SyncLogFilter }): Promise<{ rows: ChannelSyncFeedRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const c = schema.channelSyncLogs, ch = schema.channels, m = schema.masterStockCards;
    const f = q.filter;
    const conds = [];
    if (f?.action) conds.push(eq(c.action, f.action));
    if (f?.source) conds.push(eq(c.source, f.source));
    if (f?.search) conds.push(or(ilike(c.sku, `%${f.search}%`), ilike(m.name, `%${f.search}%`))!);
    // Feed detayındaki "Güncelleme Sırası": yalnız bu feed'in ürünlerinin gönderimleri (MSC.feedId).
    if (f?.feedId) conds.push(eq(m.feedId, f.feedId));
    // Site detayındaki "Güncelleme Sırası": yalnız bu kanala yapılan gönderimler.
    if (f?.channelId) conds.push(eq(c.channelId, f.channelId));
    if (f?.note) conds.push(ilike(c.note, `%${f.note}%`));
    if (f?.priceMin != null) conds.push(sql`${c.salePrice} >= ${String(f.priceMin)}`);
    if (f?.priceMax != null) conds.push(sql`${c.salePrice} <= ${String(f.priceMax)}`);
    const where = conds.length ? and(...conds) : undefined;
    const [{ value: total }] = await tx.select({ value: count() })
      .from(c).leftJoin(m, eq(m.id, c.mscId)).where(where);
    const rows = await tx.select({
      id: c.id, createdAt: c.createdAt, action: c.action, source: c.source, sku: c.sku,
      salePrice: c.salePrice, quantity: c.quantity, note: c.note,
      channelId: c.channelId, channelName: ch.name, channelType: ch.type,
      mscId: c.mscId, mscName: m.name, mscImage: sql<string | null>`${m.images}->>0`,
    }).from(c)
      .leftJoin(ch, eq(ch.id, c.channelId))
      .leftJoin(m, eq(m.id, c.mscId))
      .where(where).orderBy(desc(c.createdAt))
      .limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as ChannelSyncFeedRow[], total: Number(total) };
  });
}

/** Seçili senkron kayıtlarını siler. */
export async function deleteSyncLogs(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, (tx) => tx.delete(schema.channelSyncLogs).where(inArray(schema.channelSyncLogs.id, ids)));
}

/** Bir kanalın TÜM senkron geçmişini temizler. */
/** Retention: N günden eski fiyat/stok gönderim loglarını temizler; yayın/bağlama/kaldırma olayları saklanır. (Worker günlük çağırır).
 *  channel_sync_logs "en ufak değişiklikte kayıt" ile hızla büyür (11 günde 140K); feed_runs gibi
 *  budanmazsa Gönderim Geçmişi ekranı ve disk şişer. Admin (getDb) — retention tenant-üstü. */
export async function purgeChannelSyncLogsOlderThan(days = 14): Promise<number> {
  const res = await getDb().execute(sql`delete from channel_sync_logs where created_at < now() - (${days} || ' days')::interval and action not in ('publish', 'unpublish', 'link')`);
  return (res as unknown as { rowCount?: number }).rowCount ?? 0;
}

export async function clearSyncLogs(tenantId: string, channelId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.channelSyncLogs).where(eq(schema.channelSyncLogs.channelId, channelId));
    await tx.delete(schema.channelSyncLogs).where(eq(schema.channelSyncLogs.channelId, channelId));
    return Number(total);
  });
}
