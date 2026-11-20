// Değişiklik Geçmişi — kullanıcı işlemlerinin izi (audit_logs, RLS'li).
// Kayıt formatı: action (msc.update, msc.create, msc.delete, msc.margin-bulk, msc.lock…),
// entity ("msc" | "pricing-rule" | …), entityId, meta { name, changes:[{field,label,from,to}], note }.
import { and, count, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

/** fromRaw/toRaw: alanın HAM değerleri (geri alma için; 2026-11-21'den önceki kayıtlarda yok → yalnız görünen metinden). */
export interface AuditChange { field: string; label: string; from: string | null; to: string | null; fromRaw?: unknown; toRaw?: unknown }
export interface AuditEventInput {
  userId?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  meta?: { name?: string | null; changes?: AuditChange[]; note?: string | null } & Record<string, unknown>;
}
export interface AuditRow {
  id: string; tenantId: string; userId: string | null; userEmail: string | null;
  action: string; entity: string | null; entityId: string | null;
  meta: { name?: string | null; changes?: AuditChange[]; note?: string | null; undoneAt?: string | null; source?: string | null };
  createdAt: Date;
}

/** Toplu olay yazımı (best-effort çağrılmalı — iş akışını bloklamasın diye çağıran catch'ler). */
export async function logAuditEvents(tenantId: string, events: AuditEventInput[]): Promise<void> {
  if (!events.length) return;
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.auditLogs).values(events.map((e) => ({
      tenantId, userId: e.userId ?? null, action: e.action,
      entity: e.entity ?? null, entityId: e.entityId ?? null, meta: e.meta ?? {},
    })));
  });
}

export interface AuditPageQuery {
  pageIndex: number; pageSize: number;
  search?: string;          // meta.name / action / entityId içinde arar
  action?: string;          // birebir
  entity?: string;
  entityId?: string;        // tek varlık (ör. bir ürünün geçmişi)
  dateFrom?: Date; dateTo?: Date;
}

export async function listAuditPage(tenantId: string, q: AuditPageQuery): Promise<{ rows: AuditRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const a = schema.auditLogs, u = schema.users;
    const conds: SQL[] = [];
    if (q.search?.trim()) {
      const like = `%${q.search.trim()}%`;
      conds.push(or(sql`${a.meta}->>'name' ilike ${like}`, ilike(a.action, like), ilike(a.entityId, like))!);
    }
    if (q.action) conds.push(eq(a.action, q.action));
    if (q.entity) conds.push(eq(a.entity, q.entity));
    if (q.entityId) conds.push(eq(a.entityId, q.entityId));
    if (q.dateFrom) conds.push(gte(a.createdAt, q.dateFrom));
    if (q.dateTo) conds.push(lte(a.createdAt, q.dateTo));
    const where = conds.length ? and(...conds) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(a).where(where);
    const rows = await tx.select({
      id: a.id, tenantId: a.tenantId, userId: a.userId, action: a.action,
      entity: a.entity, entityId: a.entityId, meta: a.meta, createdAt: a.createdAt,
      userEmail: u.email,
    }).from(a).leftJoin(u, eq(u.id, a.userId)).where(where)
      .orderBy(desc(a.createdAt)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as unknown as AuditRow[], total };
  });
}

/** Filtre seçenekleri: kayıtlarda geçen action değerleri. */
export async function getAuditActionFacets(tenantId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.selectDistinct({ v: schema.auditLogs.action }).from(schema.auditLogs);
    return rows.map((r) => r.v).sort();
  });
}

export async function deleteAuditLogs(tenantId: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.delete(schema.auditLogs).where(inArray(schema.auditLogs.id, ids)).returning({ id: schema.auditLogs.id });
    return rows.length;
  });
}

/** Geri alma için kayıtları okur (en yeni önce: aynı kartta art arda değişiklikler sırayla geri alınır). */
export async function getAuditLogsByIds(tenantId: string, ids: string[]): Promise<AuditRow[]> {
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const a = schema.auditLogs;
    const rows = await tx.select({ id: a.id, tenantId: a.tenantId, userId: a.userId, action: a.action,
      entity: a.entity, entityId: a.entityId, meta: a.meta, createdAt: a.createdAt })
      .from(a).where(inArray(a.id, ids)).orderBy(desc(a.createdAt));
    return rows.map((r) => ({ ...r, userEmail: null })) as unknown as AuditRow[];
  });
}

/** Kaydı "geri alındı" diye işaretler (meta.undoneAt) — aynı kayıt iki kez geri alınmasın. */
export async function markAuditUndone(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.auditLogs).set({ meta: sql`${schema.auditLogs.meta} || jsonb_build_object('undoneAt', ${new Date().toISOString()}::text)` })
      .where(eq(schema.auditLogs.id, id));
  });
}
