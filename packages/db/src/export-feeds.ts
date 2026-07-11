// Dışa Aktar (XML feed): seçilen MSC'lerden marjlı + kura duyarlı XML üretimi için CRUD.
// XML'in kendisi web katmanında üretilir (lib/exportFeeds) — burada veri + saklama var.
import { randomBytes } from "crypto";
import { and, asc, count, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { getDb, withTenant, type Database } from "./client";
import * as schema from "./schema";

export type ExportCurrency = "TRY" | "USD" | "EUR" | "GBP";
export interface ExportField { tag: string; source: string }

export interface ExportFeedRow {
  id: string; tenantId: string; name: string; isActive: boolean;
  currency: ExportCurrency; cronExpr: string; fields: ExportField[];
  token: string; itemCount: number; fxRate: string | null;
  lastRunAt: Date | null; lastError: string | null; createdAt: Date; updatedAt: Date;
}

export interface ExportFeedInput {
  name: string; isActive?: boolean; currency?: ExportCurrency; cronExpr?: string; fields?: ExportField[];
}

export async function createExportFeed(tenantId: string, input: ExportFeedInput): Promise<ExportFeedRow> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.exportFeeds).values({
      tenantId, name: input.name, isActive: input.isActive ?? true,
      currency: input.currency ?? "TRY", cronExpr: input.cronExpr ?? "manual",
      fields: input.fields ?? [], token: randomBytes(18).toString("base64url"),
    }).returning();
    return row as unknown as ExportFeedRow;
  });
}

export async function updateExportFeed(tenantId: string, id: string, patch: Partial<ExportFeedInput>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ["name", "isActive", "currency", "cronExpr", "fields"] as const) {
      if (patch[k] !== undefined) set[k] = patch[k];
    }
    await tx.update(schema.exportFeeds).set(set).where(eq(schema.exportFeeds.id, id));
  });
}

export async function deleteExportFeeds(tenantId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.exportFeeds).where(inArray(schema.exportFeeds.id, ids));
  });
}

export async function listExportFeeds(tenantId: string): Promise<ExportFeedRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.exportFeeds.id, tenantId: schema.exportFeeds.tenantId, name: schema.exportFeeds.name,
      isActive: schema.exportFeeds.isActive, currency: schema.exportFeeds.currency, cronExpr: schema.exportFeeds.cronExpr,
      fields: schema.exportFeeds.fields, token: schema.exportFeeds.token, itemCount: schema.exportFeeds.itemCount,
      fxRate: schema.exportFeeds.fxRate, lastRunAt: schema.exportFeeds.lastRunAt, lastError: schema.exportFeeds.lastError,
      createdAt: schema.exportFeeds.createdAt, updatedAt: schema.exportFeeds.updatedAt,
    }).from(schema.exportFeeds).orderBy(desc(schema.exportFeeds.createdAt));
    return rows as unknown as ExportFeedRow[];
  });
}

export async function getExportFeed(tenantId: string, id: string): Promise<ExportFeedRow | undefined> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.exportFeeds.findFirst({ where: eq(schema.exportFeeds.id, id) });
    if (!row) return undefined;
    const { generatedXml: _xml, ...rest } = row as Record<string, unknown>;
    return rest as unknown as ExportFeedRow;
  });
}

// ————— Ürün kalemleri —————

export interface ExportItemRow {
  id: string; mscId: string; marginType: "percent" | "fixed"; marginValue: string;
  name: string | null; sku: string | null; brand: string | null; stock: number | null;
}

export async function addExportItems(
  tenantId: string, exportId: string,
  items: { mscId: string; marginType: "percent" | "fixed"; marginValue: number }[],
): Promise<number> {
  if (!items.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.insert(schema.exportFeedItems)
      .values(items.map((i) => ({ tenantId, exportId, mscId: i.mscId, marginType: i.marginType, marginValue: String(i.marginValue) })))
      .onConflictDoUpdate({
        target: [schema.exportFeedItems.exportId, schema.exportFeedItems.mscId],
        set: { marginType: sql`excluded.margin_type`, marginValue: sql`excluded.margin_value` },
      }).returning({ id: schema.exportFeedItems.id });
    await tx.update(schema.exportFeeds)
      .set({ itemCount: sql`(select count(*) from export_feed_items where export_id = ${exportId})` })
      .where(eq(schema.exportFeeds.id, exportId));
    return rows.length;
  });
}

export async function updateExportItemMargin(
  tenantId: string, itemId: string, marginType: "percent" | "fixed", marginValue: number,
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.exportFeedItems)
      .set({ marginType, marginValue: String(marginValue) })
      .where(eq(schema.exportFeedItems.id, itemId));
  });
}

export async function removeExportItems(tenantId: string, exportId: string, itemIds: string[]): Promise<void> {
  if (!itemIds.length) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.exportFeedItems)
      .where(and(eq(schema.exportFeedItems.exportId, exportId), inArray(schema.exportFeedItems.id, itemIds)));
    await tx.update(schema.exportFeeds)
      .set({ itemCount: sql`(select count(*) from export_feed_items where export_id = ${exportId})` })
      .where(eq(schema.exportFeeds.id, exportId));
  });
}

export async function listExportItems(
  tenantId: string, exportId: string,
  q: { pageIndex: number; pageSize: number; search?: string },
): Promise<{ rows: ExportItemRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const i = schema.exportFeedItems, m = schema.masterStockCards;
    const conds = [eq(i.exportId, exportId)];
    if (q.search?.trim()) conds.push(ilike(m.name, `%${q.search.trim()}%`));
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(i).innerJoin(m, eq(m.id, i.mscId)).where(where);
    const rows = await tx.select({
      id: i.id, mscId: i.mscId, marginType: i.marginType, marginValue: i.marginValue,
      name: m.name, sku: m.sku, brand: m.brand, stock: m.stock,
    }).from(i).innerJoin(m, eq(m.id, i.mscId)).where(where)
      .orderBy(asc(m.name)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as unknown as ExportItemRow[], total };
  });
}

/** XML üretimi için: kalemler + tam MSC satırları. */
export async function listExportItemsWithMsc(tenantId: string, exportId: string) {
  return withTenant(tenantId, async (tx) => {
    const i = schema.exportFeedItems, m = schema.masterStockCards;
    return tx.select({ item: i, msc: m }).from(i).innerJoin(m, eq(m.id, i.mscId))
      .where(and(eq(i.exportId, exportId), sql`${m.deletedAt} is null`)).orderBy(asc(m.name));
  });
}

export async function saveGeneratedXml(
  tenantId: string, exportId: string,
  r: { xml?: string; fxRate?: number | null; error?: string | null },
): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.exportFeeds).set({
      ...(r.xml !== undefined ? { generatedXml: r.xml } : {}),
      fxRate: r.fxRate != null ? String(r.fxRate) : undefined,
      lastRunAt: new Date(), lastError: r.error ?? null, updatedAt: new Date(),
    }).where(eq(schema.exportFeeds.id, exportId));
  });
}

/** Public servis: token'dan XML (oturumsuz, getDb — RLS dışı tek okuma). */
export async function getExportXmlByToken(token: string, db: Database = getDb()): Promise<{ xml: string; name: string } | null> {
  const row = await db.query.exportFeeds.findFirst({ where: eq(schema.exportFeeds.token, token) });
  if (!row || !row.isActive || !row.generatedXml) return null;
  return { xml: row.generatedXml, name: row.name };
}

/** Worker zamanlayıcısı: cron'lu aktif exportlar (tüm tenant'lar). */
export async function listScheduledExportFeeds(db: Database = getDb()): Promise<{ id: string; tenantId: string; cronExpr: string; lastRunAt: Date | null }[]> {
  const rows = await db.select({
    id: schema.exportFeeds.id, tenantId: schema.exportFeeds.tenantId,
    cronExpr: schema.exportFeeds.cronExpr, lastRunAt: schema.exportFeeds.lastRunAt,
  }).from(schema.exportFeeds)
    .where(and(eq(schema.exportFeeds.isActive, true), sql`${schema.exportFeeds.cronExpr} <> 'manual'`));
  return rows;
}

// ————— Abonelik hatırlatma mailleri (worker cron) —————

export interface SubscriptionMailRow {
  subscriptionId: string; tenantId: string; packageName: string;
  currentPeriodEnd: Date; ownerEmail: string | null; ownerName: string | null;
}

/** Aktif abonelikler + dönem sonu + sahibinin e-postası (worker mail cron'u için, RLS dışı). */
export async function listSubscriptionsForMailCron(db: Database = getDb()): Promise<(SubscriptionMailRow & { reminderSentAt: Date | null; expiredNoticeSentAt: Date | null })[]> {
  const s = schema.subscriptions, p = schema.packages, mem = schema.memberships, u = schema.users;
  const rows = await db.select({
    subscriptionId: s.id, tenantId: s.tenantId, packageName: p.name,
    currentPeriodEnd: s.currentPeriodEnd, reminderSentAt: s.reminderSentAt, expiredNoticeSentAt: s.expiredNoticeSentAt,
    ownerEmail: u.email, ownerName: u.name,
  }).from(s)
    .innerJoin(p, eq(p.id, s.packageId))
    .leftJoin(mem, and(eq(mem.tenantId, s.tenantId), eq(mem.role, "owner")))
    .leftJoin(u, eq(u.id, mem.userId))
    .where(and(eq(s.status, "active"), sql`${s.currentPeriodEnd} is not null`));
  return rows.filter((r) => r.currentPeriodEnd != null) as (SubscriptionMailRow & { reminderSentAt: Date | null; expiredNoticeSentAt: Date | null })[];
}

export async function markSubscriptionMailSent(
  subscriptionId: string, kind: "reminder" | "expired", db: Database = getDb(),
): Promise<void> {
  await db.update(schema.subscriptions)
    .set(kind === "reminder" ? { reminderSentAt: new Date() } : { expiredNoticeSentAt: new Date() })
    .where(eq(schema.subscriptions.id, subscriptionId));
}
