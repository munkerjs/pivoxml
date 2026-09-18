import { and, asc, count, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";
import type { MatchMethod, FeedCurrency } from "./feeds-catalog";
import type { NumberFormat } from "./feeds-pipeline";
import type { VariantSplitConfig } from "./schema/feeds";

export interface FeedRow {
  id: string; tenantId: string; supplierId: string; name: string; xmlUrl: string; status: boolean;
  productBatchSize: number; matchMethod: MatchMethod; productNodePath: string | null;
  authUsername: string | null; authHeaders: Record<string, string>; encoding: string;
  userAgent: string | null; proxyIp: string | null; newProductDays: number;
  pricesIncludeVat: boolean;
  discountsEnabled: boolean; defaultProfitMargin: string | null; fallbackCurrency: FeedCurrency;
  numberFormat: NumberFormat; numberFormatByCurrency: Record<string, string>;
  fxSource: "tcmb" | "manual" | "xml"; fxManualUsd: string | null; fxManualEur: string | null; fxManualGbp: string | null;
  fxXmlUsdAttr: string | null; fxXmlEurAttr: string | null; fxXmlGbpAttr: string | null;
  scheduleStatus: boolean; cronExpr: string | null;
  variantSplit: VariantSplitConfig | null;
  lastRunAt: Date | null; createdAt: Date; updatedAt: Date;
}
export interface FeedListRow extends FeedRow { supplierName: string | null }

export interface FeedInput {
  supplierId: string; name: string; xmlUrl?: string; status?: boolean; productBatchSize?: number;
  matchMethod?: MatchMethod; productNodePath?: string | null; authUsername?: string | null;
  authPassword?: string; authHeaders?: Record<string, string>; encoding?: string;
  userAgent?: string | null; proxyIp?: string | null; newProductDays?: number;
  pricesIncludeVat?: boolean;
  discountsEnabled?: boolean; defaultProfitMargin?: string | null; fallbackCurrency?: FeedCurrency;
  numberFormat?: NumberFormat; numberFormatByCurrency?: Record<string, string>;
  fxSource?: "tcmb" | "manual" | "xml"; fxManualUsd?: string | null; fxManualEur?: string | null; fxManualGbp?: string | null;
  fxXmlUsdAttr?: string | null; fxXmlEurAttr?: string | null; fxXmlGbpAttr?: string | null;
  scheduleStatus?: boolean; cronExpr?: string | null;
  variantSplit?: VariantSplitConfig | null;
}

const ASSIGNABLE = [
  "supplierId", "name", "xmlUrl", "status", "productBatchSize", "matchMethod", "productNodePath",
  "authUsername", "authHeaders", "encoding", "userAgent", "proxyIp", "newProductDays", "pricesIncludeVat", "discountsEnabled", "defaultProfitMargin", "fallbackCurrency", "numberFormat", "numberFormatByCurrency", "fxSource",
  "fxManualUsd", "fxManualEur", "fxManualGbp", "fxXmlUsdAttr", "fxXmlEurAttr", "fxXmlGbpAttr", "scheduleStatus", "cronExpr", "variantSplit",
] as const;

function applyInput(set: Record<string, unknown>, input: Partial<FeedInput>) {
  for (const k of ASSIGNABLE) if (input[k] !== undefined) set[k] = input[k];
  if (input.authPassword !== undefined && input.authPassword !== "") set.authPasswordEnc = encryptSecret(input.authPassword);
}

export async function createFeed(tenantId: string, input: FeedInput): Promise<FeedRow> {
  return withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { tenantId };
    applyInput(set, input);
    const [row] = await tx.insert(schema.supplierFeeds).values(set as typeof schema.supplierFeeds.$inferInsert).returning();
    return row as FeedRow;
  });
}

export async function updateFeed(tenantId: string, id: string, patch: Partial<FeedInput>): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    applyInput(set, patch);
    await tx.update(schema.supplierFeeds).set(set).where(eq(schema.supplierFeeds.id, id));
  });
}

/** Feed sayısı — paket limiti (maxFeeds) için. */
export async function countFeeds(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ n: count() }).from(schema.supplierFeeds);
    return Number(r?.n ?? 0);
  });
}

/** Çalıştırma sonrası lastRunAt'i şimdiye çeker (zamanlayıcı tekrarını önler). */
export async function setFeedLastRun(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierFeeds).set({ lastRunAt: new Date() }).where(eq(schema.supplierFeeds.id, id));
  });
}

export interface ScheduledFeed { id: string; tenantId: string; cronExpr: string | null; lastRunAt: Date | null }
/** Zamanlaması aktif + feed'i aktif tüm feed'ler (global; worker zamanlayıcısı için). */
export async function listScheduledFeeds(): Promise<ScheduledFeed[]> {
  const db = getDb();
  const rows = await db.select({
    id: schema.supplierFeeds.id, tenantId: schema.supplierFeeds.tenantId,
    cronExpr: schema.supplierFeeds.cronExpr, lastRunAt: schema.supplierFeeds.lastRunAt,
  }).from(schema.supplierFeeds)
    .innerJoin(schema.suppliers, eq(schema.suppliers.id, schema.supplierFeeds.supplierId))
    .where(and(
      eq(schema.supplierFeeds.scheduleStatus, true),
      eq(schema.supplierFeeds.status, true),
      eq(schema.suppliers.xmlIntegrationActive, true),
    ));
  return rows as ScheduledFeed[];
}

export interface CalendarFeed { id: string; name: string; supplierName: string | null; cronExpr: string; scheduleStatus: boolean; lastRunAt: Date | null }
/** Bu tenant'ın cron tanımlı feed'leri (çalışma takvimi için). */
export async function listFeedsForCalendar(tenantId: string): Promise<CalendarFeed[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.supplierFeeds.id, name: schema.supplierFeeds.name, supplierName: schema.suppliers.name, cronExpr: schema.supplierFeeds.cronExpr,
      scheduleStatus: schema.supplierFeeds.scheduleStatus, lastRunAt: schema.supplierFeeds.lastRunAt,
    }).from(schema.supplierFeeds)
      .leftJoin(schema.suppliers, eq(schema.suppliers.id, schema.supplierFeeds.supplierId))
      .where(and(
        sql`${schema.supplierFeeds.cronExpr} is not null`,
        sql`${schema.supplierFeeds.cronExpr} <> ''`,
        sql`${schema.supplierFeeds.cronExpr} <> 'manual'`,
      ))
      .orderBy(asc(schema.supplierFeeds.name));
    return rows as CalendarFeed[];
  });
}

export interface ScheduledFeedAdmin {
  id: string; tenantId: string; tenantName: string | null; name: string;
  cronExpr: string | null; scheduleStatus: boolean; status: boolean; lastRunAt: Date | null;
}
/** Cron ifadesi tanımlı TÜM feed'ler (tüm kiracılar) — admin Cron paneli için. */
export async function listScheduledFeedsAdmin(): Promise<ScheduledFeedAdmin[]> {
  const db = getDb();
  const rows = await db.select({
    id: schema.supplierFeeds.id, tenantId: schema.supplierFeeds.tenantId, tenantName: schema.tenants.name,
    name: schema.supplierFeeds.name, cronExpr: schema.supplierFeeds.cronExpr,
    scheduleStatus: schema.supplierFeeds.scheduleStatus, status: schema.supplierFeeds.status,
    lastRunAt: schema.supplierFeeds.lastRunAt,
  }).from(schema.supplierFeeds)
    .leftJoin(schema.tenants, eq(schema.tenants.id, schema.supplierFeeds.tenantId))
    .where(and(sql`${schema.supplierFeeds.cronExpr} IS NOT NULL`, sql`${schema.supplierFeeds.cronExpr} <> ''`, sql`${schema.supplierFeeds.cronExpr} <> 'manual'`))
    .orderBy(desc(schema.supplierFeeds.scheduleStatus), asc(schema.supplierFeeds.name));
  return rows as ScheduledFeedAdmin[];
}

/** Feed zamanlamasını aç/kapat (admin; kiracı bağımsız). */
export async function setFeedScheduleStatus(feedId: string, enabled: boolean): Promise<void> {
  const db = getDb();
  await db.update(schema.supplierFeeds).set({ scheduleStatus: enabled }).where(eq(schema.supplierFeeds.id, feedId));
}

/** Admin Cron paneli "şimdi çalıştır" için feed'in kiracısını bulur. */
export async function getFeedTenant(feedId: string): Promise<string | null> {
  const db = getDb();
  const [row] = await db.select({ tenantId: schema.supplierFeeds.tenantId }).from(schema.supplierFeeds).where(eq(schema.supplierFeeds.id, feedId)).limit(1);
  return row?.tenantId ?? null;
}

export async function getFeed(tenantId: string, id: string): Promise<FeedRow | undefined> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.supplierFeeds.findFirst({ where: eq(schema.supplierFeeds.id, id) });
    return row as FeedRow | undefined;
  });
}

export async function getFeedAuthPassword(tenantId: string, id: string): Promise<string | null> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.supplierFeeds.findFirst({ where: eq(schema.supplierFeeds.id, id) });
    const enc = (row as { authPasswordEnc?: string | null } | undefined)?.authPasswordEnc;
    return enc ? decryptSecret(enc) : null;
  });
}

export async function deleteFeeds(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.supplierFeeds).where(inArray(schema.supplierFeeds.id, ids));
  });
}

export interface FeedSampleCache {
  products: { fields: { path: string; value: string }[] }[];
  detectedPath: string;
}

export async function getFeedSampleCache(tenantId: string, feedId: string): Promise<{ cache: FeedSampleCache | null; cachedAt: Date | null }> {
  return withTenant(tenantId, async (tx) => {
    const row = await tx.query.supplierFeeds.findFirst({ where: eq(schema.supplierFeeds.id, feedId) });
    const r = row as { sampleCache?: FeedSampleCache | null; sampleCachedAt?: Date | null } | undefined;
    return { cache: r?.sampleCache ?? null, cachedAt: r?.sampleCachedAt ?? null };
  });
}

export async function setFeedSampleCache(tenantId: string, feedId: string, cache: FeedSampleCache): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.supplierFeeds).set({ sampleCache: cache, sampleCachedAt: new Date() }).where(eq(schema.supplierFeeds.id, feedId));
  });
}

export interface FeedsPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }

export async function listFeedsPage(tenantId: string, q: FeedsPageQuery): Promise<{ rows: FeedListRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const where: SQL | undefined = q.search ? ilike(schema.supplierFeeds.name, `%${q.search}%`) : undefined;
    const [{ value: total }] = await tx.select({ value: count() }).from(schema.supplierFeeds).where(where);
    const orderCol = q.sort?.id === "name" ? schema.supplierFeeds.name : schema.supplierFeeds.createdAt;
    const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);
    const rows = await tx.select({
      id: schema.supplierFeeds.id, tenantId: schema.supplierFeeds.tenantId, supplierId: schema.supplierFeeds.supplierId,
      name: schema.supplierFeeds.name, xmlUrl: schema.supplierFeeds.xmlUrl, status: schema.supplierFeeds.status,
      productBatchSize: schema.supplierFeeds.productBatchSize, matchMethod: schema.supplierFeeds.matchMethod,
      productNodePath: schema.supplierFeeds.productNodePath, authUsername: schema.supplierFeeds.authUsername,
      authHeaders: schema.supplierFeeds.authHeaders, encoding: schema.supplierFeeds.encoding,
      userAgent: schema.supplierFeeds.userAgent, proxyIp: schema.supplierFeeds.proxyIp,
      fallbackCurrency: schema.supplierFeeds.fallbackCurrency, fxSource: schema.supplierFeeds.fxSource,
      scheduleStatus: schema.supplierFeeds.scheduleStatus, cronExpr: schema.supplierFeeds.cronExpr,
      lastRunAt: schema.supplierFeeds.lastRunAt, createdAt: schema.supplierFeeds.createdAt, updatedAt: schema.supplierFeeds.updatedAt,
      supplierName: schema.suppliers.name,
    }).from(schema.supplierFeeds)
      .leftJoin(schema.suppliers, eq(schema.suppliers.id, schema.supplierFeeds.supplierId))
      .where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedListRow[], total };
  });
}
