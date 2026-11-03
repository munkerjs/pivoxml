import { sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";

export interface SyncMonitorRow {
  id: string; mscId: string; name: string; sku: string | null; feedId: string | null; feedName: string | null;
  poolUpdatedAt: Date | null; pendingAt: Date | null; lastAttemptAt: Date | null; nextRetryAt: Date | null;
  lastSentAt: Date | null; lastPrice: string | null; lastStock: number | null; state: string; attempts: number; fields: string[] | null;
}
export interface SyncMonitorSite { id: string; name: string; active: boolean; pending: number; retrying: number; total: number }
export interface SyncMonitorFeed { id: string; name: string; lastRunAt: Date | null; status: string | null; finishedAt: Date | null; updatedCount: number }
export interface SyncMonitorOverview { total: number; pending: number; retrying: number; lastSentAt: Date | null; feeds: SyncMonitorFeed[] }
export interface SyncMonitorQuery { pageIndex: number; pageSize: number; sorting?: { id: string; desc: boolean }[]; globalFilter?: string }
export interface SyncMonitorFilter { feedId?: string; state?: string; from?: string; to?: string }
export interface SyncMonitorEvent { id: string; at: Date; action: string; source: string; note: string | null; price: string | null; stock: number | null }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function checkId(id: string) { if (!uuid.test(id)) throw new Error("Geçersiz kimlik"); }
function rows<T>(result: unknown): T[] { return ((result as { rows?: T[] }).rows ?? result) as T[]; }
function date(value: unknown): Date | null { return value == null ? null : new Date(value as string); }
const outstanding = sql`(p.pending_at is not null
  or ((p.update_fields is null or p.update_fields @> '["price"]'::jsonb) and p.last_synced_price is null)
  or ((p.update_fields is null or p.update_fields @> '["stock"]'::jsonb) and p.last_synced_stock is null))`;
const target = sql`(p.woo_product_id is not null or coalesce(p.external_sku, '') <> '')`;
// Backoff yalnız uygunluk zamanı; worker'ın kesin çalışma zamanı değildir.
const state = sql`case when p.status = 'removed' then 'removed'
  when not ${target} then 'unlinked'
  when ch.status and ${target} and fp.removed_at is not null then 'removal_pending'
  when not ch.status or p.update_fields = '[]'::jsonb then 'disabled'
  when coalesce(p.mp_batch_id, '') <> '' then 'accepted'
  when ${target} and ${outstanding} and p.sync_attempts > 0 then 'retry'
  when ${target} and ${outstanding} then 'pending' else 'idle' end`;
const joins = sql`from msc_publications p
  join channels ch on ch.id = p.channel_id
  join master_stock_cards m on m.id = p.msc_id
  left join supplier_feeds f on f.id = m.feed_id
  left join feed_products fp on fp.id = m.source_feed_product_id and fp.feed_id = m.feed_id`;
const siteScope = sql`ch.type in ('woocommerce', 'smartstore') and m.deleted_at is null`;
const sent = sql`(select max(l.created_at) from channel_sync_logs l where l.channel_id = p.channel_id and l.msc_id = p.msc_id
  and l.action in ('price-stock','publish','stock-zero'))`;
const projection = sql`p.id, p.msc_id as "mscId", m.name, m.sku, m.feed_id as "feedId", f.name as "feedName",
  fp.updated_at as "poolUpdatedAt", p.pending_at as "pendingAt", p.last_sync_attempt_at as "lastAttemptAt",
  case when ${state} = 'retry' and p.last_sync_attempt_at is not null
    then p.last_sync_attempt_at + interval '5 minutes' * power(2, least(p.sync_attempts, 6)) end as "nextRetryAt",
  ${sent} as "lastSentAt", p.last_synced_price as "lastPrice", p.last_synced_stock as "lastStock",
  ${state} as state, p.sync_attempts as attempts, p.update_fields as fields`;
function product(row: SyncMonitorRow): SyncMonitorRow {
  return { ...row, poolUpdatedAt: date(row.poolUpdatedAt), pendingAt: date(row.pendingAt), lastAttemptAt: date(row.lastAttemptAt), nextRetryAt: date(row.nextRetryAt), lastSentAt: date(row.lastSentAt) };
}
const sortColumns: Record<string, SQL> = {
  name: sql`m.name`, sku: sql`m.sku`, feedName: sql`f.name`, poolUpdatedAt: sql`fp.updated_at`, pendingAt: sql`p.pending_at`,
  lastAttemptAt: sql`p.last_sync_attempt_at`, lastSentAt: sent, lastPrice: sql`p.last_synced_price`, lastStock: sql`p.last_synced_stock`, state, attempts: sql`p.sync_attempts`,
};
function conditions(channelId: string, q: SyncMonitorQuery, filter: SyncMonitorFilter): SQL {
  checkId(channelId);
  const parts = [siteScope, sql`p.channel_id = ${channelId}::uuid`];
  if (filter.feedId) { checkId(filter.feedId); parts.push(sql`m.feed_id = ${filter.feedId}::uuid`); }
  if (filter.state) {
    if (!["pending", "retry", "accepted", "idle", "removed", "disabled", "removal_pending", "unlinked"].includes(filter.state)) throw new Error("Geçersiz durum");
    parts.push(sql`${state} = ${filter.state}`);
  }
  for (const [key, op] of [["from", ">="], ["to", "<="]] as const) {
    const value = filter[key];
    if (!value) continue;
    // Panelin tarih alanları Türkiye takvim günüdür (Europe/Istanbul, UTC+03).
    const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    if (dayOnly) {
      const day = new Date(value);
      if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw new Error("Geçersiz tarih");
    }
    const parsed = new Date(dayOnly ? `${value}T${key === "to" ? "23:59:59.999" : "00:00:00.000"}+03:00` : value);
    if (!Number.isFinite(parsed.getTime())) throw new Error("Geçersiz tarih");
    parts.push(sql`fp.updated_at ${sql.raw(op)} ${parsed.toISOString()}::timestamptz`);
  }
  const search = q.globalFilter?.trim().slice(0, 200);
  if (search) { const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`; parts.push(sql`(m.name ilike ${pattern} or m.sku ilike ${pattern})`); }
  return sql.join(parts, sql` and `);
}

export async function listSyncMonitorSites(tenantId: string): Promise<SyncMonitorSite[]> {
  return withTenant(tenantId, async tx => rows<SyncMonitorSite>(await tx.execute(sql`
    select ch.id, ch.name, ch.status as active, count(p.id)::int as total,
      count(p.id) filter (where ${state} in ('pending','retry','removal_pending'))::int as pending,
      count(p.id) filter (where ${state} = 'retry')::int as retrying
    from channels ch left join (msc_publications p join master_stock_cards m on m.id = p.msc_id and m.deleted_at is null)
      on p.channel_id = ch.id
    left join feed_products fp on fp.id=m.source_feed_product_id and fp.feed_id=m.feed_id
    where ch.type in ('woocommerce','smartstore') and ch.purpose = 'store'
    group by ch.id order by ch.name, ch.id`)));
}
export async function getSyncMonitorOverview(tenantId: string, channelId: string): Promise<SyncMonitorOverview> {
  checkId(channelId);
  return withTenant(tenantId, async tx => {
    const [totals] = rows<Omit<SyncMonitorOverview, "feeds">>(await tx.execute(sql`
      select count(*)::int as total, count(*) filter (where ${state} in ('pending','retry','removal_pending'))::int as pending,
      count(*) filter (where ${state} = 'retry')::int as retrying, null as "lastSentAt"
      ${joins} where ${siteScope} and p.channel_id = ${channelId}::uuid`));
    const [latest] = rows<{ at: Date | null }>(await tx.execute(sql`
      select max(l.created_at) as at from channel_sync_logs l
      join channels ch on ch.id=l.channel_id
      join msc_publications p on p.channel_id=l.channel_id and p.msc_id=l.msc_id
      join master_stock_cards m on m.id=p.msc_id
      where ${siteScope} and l.channel_id=${channelId}::uuid and l.action in ('price-stock','publish','stock-zero')`));
    const feeds = rows<SyncMonitorFeed>(await tx.execute(sql`
      select f.id, f.name, r.started_at as "lastRunAt", r.status, r.finished_at as "finishedAt", coalesce(r.updated_count,0)::int as "updatedCount"
      from supplier_feeds f left join lateral (select started_at,status,finished_at,updated_count from feed_runs r
        where r.feed_id = f.id order by started_at desc, id desc limit 1) r on true
      where exists (select 1 from msc_publications p join master_stock_cards m on m.id=p.msc_id join channels ch on ch.id=p.channel_id
        where ${siteScope} and p.channel_id=${channelId}::uuid and m.feed_id=f.id) order by f.name,f.id`));
    return { ...totals, lastSentAt: date(latest.at), feeds: feeds.map(f => ({ ...f, lastRunAt: date(f.lastRunAt), finishedAt: date(f.finishedAt) })) };
  });
}
export async function listSyncMonitorProducts(tenantId: string, channelId: string, q: SyncMonitorQuery, filter: SyncMonitorFilter = {}): Promise<{ rows: SyncMonitorRow[]; total: number }> {
  const where = conditions(channelId, q, filter);
  const size = Number.isFinite(q.pageSize) ? Math.max(1, Math.min(1000, Math.trunc(q.pageSize))) : 100;
  const page = Number.isFinite(q.pageIndex) ? Math.max(0, Math.min(1000000, Math.trunc(q.pageIndex))) : 0;
  const sorts = (q.sorting ?? []).slice(0, 3).filter(s => Object.hasOwn(sortColumns, s.id)).map(s => sql`${sortColumns[s.id]} ${sql.raw(s.desc ? "desc" : "asc")} nulls last`);
  if (!sorts.length) sorts.push(sql`p.pending_at desc nulls last`);
  sorts.push(sql`p.id asc`);
  return withTenant(tenantId, async tx => {
    const [count] = rows<{ total: number }>(await tx.execute(sql`select count(*)::int as total ${joins} where ${where}`));
    const result = rows<SyncMonitorRow>(await tx.execute(sql`select ${projection} ${joins} where ${where} order by ${sql.join(sorts, sql`, `)} limit ${size} offset ${page * size}`));
    return { rows: result.map(product), total: count.total };
  });
}
export async function getSyncMonitorProductHistory(tenantId: string, channelId: string, publicationId: string): Promise<{ product: SyncMonitorRow; events: SyncMonitorEvent[] } | null> {
  checkId(channelId); checkId(publicationId);
  return withTenant(tenantId, async tx => {
    const [row] = rows<SyncMonitorRow>(await tx.execute(sql`select ${projection} ${joins} where ${siteScope} and p.channel_id=${channelId}::uuid and p.id=${publicationId}::uuid limit 1`));
    if (!row) return null;
    const events = rows<SyncMonitorEvent>(await tx.execute(sql`select id,created_at as at,action,source,note,sale_price as price,quantity as stock
      from channel_sync_logs where channel_id=${channelId}::uuid and msc_id=${row.mscId}::uuid order by created_at desc,id desc limit 50`));
    return { product: product(row), events: events.map(e => ({ ...e, at: date(e.at)! })) };
  });
}
export async function getSyncMonitorTargets(tenantId: string, mscIds: string[], channelId?: string): Promise<{ channelId: string; total: number }[]> {
  if (channelId) checkId(channelId);
  const ids = [...new Set(mscIds)]; ids.forEach(checkId);
  if (!ids.length) return [];
  return withTenant(tenantId, async tx => {
    const totals = new Map<string, number>();
    for (let offset = 0; offset < ids.length; offset += 1000) {
      const batch = ids.slice(offset, offset + 1000);
      const result = rows<{ channelId: string; total: number }>(await tx.execute(sql`select p.channel_id as "channelId",count(*)::int as total
        ${joins} where ${siteScope} and ch.status and p.status <> 'removed' and ${target}
        and p.msc_id in (${sql.join(batch.map(id => sql`${id}::uuid`), sql`,`)}) ${channelId ? sql`and p.channel_id=${channelId}::uuid` : sql``} group by p.channel_id`));
      for (const r of result) totals.set(r.channelId, (totals.get(r.channelId) ?? 0) + r.total);
    }
    return [...totals].map(([channelId, total]) => ({ channelId, total }));
  });
}
