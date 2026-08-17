import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, withTenant } from "./client";
import * as schema from "./schema";

export type RunTrigger = "manual" | "scheduled";
export type RunStatus = "running" | "success" | "error" | "canceled";
export type RunEventType =
  | "skipped_no_match" | "skipped_rule" | "skipped_no_value"
  | "mapping_failed" | "http_error" | "parse_error" | "error"
  | "updated"; // fiyat/stok değişimi (level=info)

export interface FeedRunRow {
  id: string; tenantId: string; feedId: string; trigger: RunTrigger; status: RunStatus;
  startedAt: Date; finishedAt: Date | null; readCount: number; insertedCount: number;
  updatedCount: number; skippedCount: number; errorCount: number; errorMessage: string | null;
  processedCount: number; totalBytes: number; lastRef: string | null; lastName: string | null; lastImage: string | null; cancelRequested: boolean;
}
export interface FeedRunEventRow {
  id: string; tenantId: string; runId: string; feedId: string; level: "info" | "warn" | "error";
  type: RunEventType; productRef: string | null;
  productName: string | null; productSku: string | null; productPrice: string | null; productStock: string | null;
  productCurrency: string | null; productStockUnit: string | null; productVat: string | null;
  message: string; createdAt: Date;
}
export interface FinishRunPatch {
  status: RunStatus; readCount: number; insertedCount: number; updatedCount: number;
  skippedCount: number; errorCount: number; errorMessage?: string | null;
}

export async function createFeedRun(tenantId: string, feedId: string, trigger: RunTrigger): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.feedRuns).values({ tenantId, feedId, trigger }).returning({ id: schema.feedRuns.id });
    return row.id;
  });
}

export async function finishFeedRun(tenantId: string, runId: string, patch: FinishRunPatch): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.feedRuns).set({ ...patch, finishedAt: new Date() }).where(eq(schema.feedRuns.id, runId));
  });
}

export interface FeedRunEventInput {
  runId: string; feedId: string; level: "info" | "warn" | "error"; type: RunEventType; productRef?: string | null;
  productName?: string | null; productSku?: string | null; productPrice?: string | null; productStock?: string | null;
  productCurrency?: string | null; productStockUnit?: string | null; productVat?: string | null;
  message?: string;
}

const eventValues = (tenantId: string, e: FeedRunEventInput) => ({
  tenantId, runId: e.runId, feedId: e.feedId, level: e.level, type: e.type,
  productRef: e.productRef ?? null, productName: e.productName ?? null, productSku: e.productSku ?? null,
  productPrice: e.productPrice ?? null, productStock: e.productStock ?? null,
  productCurrency: e.productCurrency ?? null, productStockUnit: e.productStockUnit ?? null, productVat: e.productVat ?? null,
  message: e.message ?? "",
});

export async function addFeedRunEvent(tenantId: string, e: FeedRunEventInput): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.feedRunEvents).values(eventValues(tenantId, e));
  });
}

/** Çoklu run olayını tek sorguda yazar (ör. bir partideki güncelleme diff'leri). */
export async function addFeedRunEvents(tenantId: string, events: FeedRunEventInput[]): Promise<void> {
  if (events.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.insert(schema.feedRunEvents).values(events.map((e) => eventValues(tenantId, e)));
  });
}

export async function getFeedRun(tenantId: string, runId: string): Promise<FeedRunRow | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns).where(eq(schema.feedRuns.id, runId)).limit(1);
    return (rows[0] as FeedRunRow) ?? null;
  });
}

export async function listFeedRuns(tenantId: string, feedId: string, days = 14): Promise<FeedRunRow[]> {
  const since = new Date(Date.now() - days * 86400000);
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns)
      .where(and(eq(schema.feedRuns.feedId, feedId), gte(schema.feedRuns.startedAt, since)))
      .orderBy(desc(schema.feedRuns.startedAt));
    return rows as FeedRunRow[];
  });
}

export async function listFeedRunEvents(tenantId: string, runId: string): Promise<FeedRunEventRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRunEvents)
      .where(eq(schema.feedRunEvents.runId, runId))
      .orderBy(asc(schema.feedRunEvents.createdAt));
    return rows as FeedRunEventRow[];
  });
}

export async function updateFeedRunProgress(tenantId: string, runId: string, p: { processedCount: number; totalBytes: number; lastRef: string; lastName?: string | null; lastImage?: string | null }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.feedRuns).set({ processedCount: p.processedCount, totalBytes: p.totalBytes, lastRef: p.lastRef, lastName: p.lastName ?? null, lastImage: p.lastImage ?? null }).where(eq(schema.feedRuns.id, runId));
  });
}

/** Çalışan run için iptal isteği işaretler (runEngine parti aralarında kontrol eder). */
export async function requestCancelLatestRun(tenantId: string, feedId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: schema.feedRuns.id }).from(schema.feedRuns)
      .where(and(eq(schema.feedRuns.feedId, feedId), eq(schema.feedRuns.status, "running")))
      .orderBy(desc(schema.feedRuns.startedAt)).limit(1);
    if (!rows[0]) return false;
    await tx.update(schema.feedRuns).set({ cancelRequested: true }).where(eq(schema.feedRuns.id, rows[0].id));
    return true;
  });
}

export async function isRunCanceled(tenantId: string, runId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ c: schema.feedRuns.cancelRequested }).from(schema.feedRuns).where(eq(schema.feedRuns.id, runId)).limit(1);
    return !!rows[0]?.c;
  });
}

export interface FeedRunsPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean } }
export async function listFeedRunsPage(tenantId: string, feedId: string, q: FeedRunsPageQuery): Promise<{ rows: FeedRunRow[]; total: number }> {
  const since = new Date(Date.now() - 14 * 86400000);
  return withTenant(tenantId, async (tx) => {
    const r = schema.feedRuns;
    const where = and(eq(r.feedId, feedId), gte(r.startedAt, since));
    const [{ value: total }] = await tx.select({ value: count() }).from(r).where(where);
    const COLS = { startedAt: r.startedAt, finishedAt: r.finishedAt, status: r.status, readCount: r.readCount, insertedCount: r.insertedCount, skippedCount: r.skippedCount } as const;
    const col = (q.sort && q.sort.id in COLS) ? COLS[q.sort.id as keyof typeof COLS] : r.startedAt;
    const order = q.sort?.desc === false ? asc(col) : desc(col);
    const rows = await tx.select().from(r).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedRunRow[], total };
  });
}

export async function deleteFeedRuns(tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedRuns).where(inArray(schema.feedRuns.id, ids));
  });
}

export async function getLatestFeedRun(tenantId: string, feedId: string): Promise<FeedRunRow | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(schema.feedRuns).where(eq(schema.feedRuns.feedId, feedId)).orderBy(desc(schema.feedRuns.startedAt)).limit(1);
    return (rows[0] as FeedRunRow) ?? null;
  });
}

/** En son BAŞARILI çalıştırmada okunan ürün sayısı — canlı ilerleme yüzdesi tahmini için (feed'ler
 *  genelde tutarlı sayıda ürün taşır). İlk çalıştırmada geçmiş yoksa null döner. */
export async function getLastSuccessfulReadCount(tenantId: string, feedId: string): Promise<number | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ readCount: schema.feedRuns.readCount }).from(schema.feedRuns)
      .where(and(eq(schema.feedRuns.feedId, feedId), eq(schema.feedRuns.status, "success")))
      .orderBy(desc(schema.feedRuns.startedAt)).limit(1);
    return rows[0]?.readCount ?? null;
  });
}

/** Son N BAŞARILI turun EN BÜYÜK okuma sayısı — katalog-silme guard'ının tabanı. Neden max(son N) yerine
 *  yalnız son başarılı DEĞİL: büyük düşüş turu "success" bittiğinden (fiyat/stok yine yayılsın diye), yalnız-son
 *  taban bir sonraki tur düşük değere ÇÖKER ve koruma 1 turdan sonra biter → tedarikçi 2+ tur boyunca kısmi
 *  (truncated) dönerse 2. turda katalog yanlışlıkla kaldırılıp sitede stok sıfırlanırdı. max(son N) ile koruma
 *  ~N tur sürer (geçici kesinti tamamen korunur); N tur boyunca DÜŞÜK kalırsa (gerçek kalıcı daralma) taban
 *  doğal olarak düşer ve kaldırma devreye girer — sınırlı, kendini onaran koruma. */
export async function getRecentMaxSuccessReadCount(tenantId: string, feedId: string, lastN = 5): Promise<number | null> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ readCount: schema.feedRuns.readCount }).from(schema.feedRuns)
      .where(and(eq(schema.feedRuns.feedId, feedId), eq(schema.feedRuns.status, "success")))
      .orderBy(desc(schema.feedRuns.startedAt)).limit(lastN);
    const counts = rows.map((r) => r.readCount).filter((n): n is number => typeof n === "number");
    return counts.length ? Math.max(...counts) : null;
  });
}

export interface RunEventFilters {
  type?: string; productName?: string; sku?: string; currency?: string; stockUnit?: string; vat?: string;
}
export interface RunEventsPageQuery { pageIndex: number; pageSize: number; search?: string; filters?: RunEventFilters; sort?: { id: string; desc: boolean } }
export async function listFeedRunEventsPage(tenantId: string, runId: string, q: RunEventsPageQuery): Promise<{ rows: FeedRunEventRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const e = schema.feedRunEvents;
    const conds = [eq(e.runId, runId)];
    if (q.search) {
      const s = `%${q.search}%`;
      conds.push(or(ilike(e.productName, s), ilike(e.productSku, s), ilike(e.productRef, s))!);
    }
    const f = q.filters ?? {};
    if (f.type) conds.push(eq(e.type, f.type));
    if (f.productName) conds.push(ilike(e.productName, `%${f.productName}%`));
    if (f.sku) conds.push(ilike(e.productSku, `%${f.sku}%`));
    if (f.currency) conds.push(ilike(e.productCurrency, `%${f.currency}%`));
    if (f.stockUnit) conds.push(ilike(e.productStockUnit, `%${f.stockUnit}%`));
    if (f.vat) conds.push(ilike(e.productVat, `%${f.vat}%`));
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: count() }).from(e).where(where);
    const COLS = {
      type: e.type, productName: e.productName, productSku: e.productSku, productPrice: e.productPrice,
      productStock: e.productStock, productCurrency: e.productCurrency, productStockUnit: e.productStockUnit,
      productVat: e.productVat, createdAt: e.createdAt,
    } as const;
    const col = (q.sort && q.sort.id in COLS) ? COLS[q.sort.id as keyof typeof COLS] : e.createdAt;
    const order = q.sort ? (q.sort.desc ? desc(col) : asc(col)) : asc(e.createdAt);
    const rows = await tx.select().from(e).where(where).orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as FeedRunEventRow[], total };
  });
}

/** Bir çalıştırmanın olaylarındaki benzersiz para birimi + stok birimi değerleri (filtre açılır listeleri için). */
export async function getRunEventFacets(tenantId: string, runId: string): Promise<{ currencies: string[]; stockUnits: string[] }> {
  return withTenant(tenantId, async (tx) => {
    const e = schema.feedRunEvents;
    const cur = await tx.selectDistinct({ v: e.productCurrency }).from(e).where(and(eq(e.runId, runId), isNotNull(e.productCurrency)));
    const unit = await tx.selectDistinct({ v: e.productStockUnit }).from(e).where(and(eq(e.runId, runId), isNotNull(e.productStockUnit)));
    const clean = (rows: { v: string | null }[]) => [...new Set(rows.map((r) => r.v).filter((x): x is string => !!x && x.trim() !== ""))].sort();
    return { currencies: clean(cur), stockUnits: clean(unit) };
  });
}

/**
 * Kaynak tüketimi (ADMIN, tüm tenant'lar). Feed başına CPU/RAM ÖLÇÜLEMEZ — worker tek Node süreci,
 * 4 işi aynı heap/event loop'ta çalıştırır; async göreve bellek/CPU atfetmek uydurma olurdu.
 * Bunun yerine GERÇEKTEN ölçülen maliyet göstergeleri: süre, okunan ürün, indirilen bayt.
 * NOT: feed_runs 14 gün sonra silinir (purgeFeedRunsOlderThan) → rapor en fazla son 14 günü görür.
 */
export interface ResourceUsageRow {
  key: string; label: string; tenantName: string | null;
  runs: number; errorRuns: number; totalSec: number; products: number; bytes: number; lastRunAt: Date | null;
}

/** Bitmiş run'ların toplam süresi (sn). Devam edenler süreye katılmaz (şişirmesin). */
const TOTAL_SEC = sql<number>`coalesce(sum(extract(epoch from (${schema.feedRuns.finishedAt} - ${schema.feedRuns.startedAt}))) filter (where ${schema.feedRuns.finishedAt} is not null), 0)::float8`;
const RUNS = sql<number>`count(*)::int`;
const ERR_RUNS = sql<number>`count(*) filter (where ${schema.feedRuns.status} = 'error')::int`;
const PRODUCTS = sql<number>`coalesce(sum(${schema.feedRuns.readCount}), 0)::int`;
const BYTES = sql<number>`coalesce(sum(${schema.feedRuns.totalBytes}), 0)::float8`;

function rangeConds(from?: Date, to?: Date): SQL[] {
  const c: SQL[] = [];
  // Ham sql`` şablonuna Date geçmek sürücüde patlar (tip çıkarılamaz); drizzle operatörleri
  // kolon tipini bildiği için timestamptz'i doğru kodlar.
  if (from) c.push(gte(schema.feedRuns.startedAt, from));
  if (to) c.push(lt(schema.feedRuns.startedAt, to));
  return c;
}

/** Müşteri (üyelik) bazlı tüketim — "kim sunucuyu yoruyor". */
export async function feedResourceUsageByTenant(opts: { from?: Date; to?: Date } = {}): Promise<ResourceUsageRow[]> {
  const db = getDb();
  const conds = rangeConds(opts.from, opts.to);
  const rows = await db.select({
    key: schema.tenants.id,
    label: sql<string>`coalesce(${schema.tenants.name}, '—')`,
    runs: RUNS, errorRuns: ERR_RUNS, totalSec: TOTAL_SEC, products: PRODUCTS, bytes: BYTES,
    lastRunAt: sql<Date | null>`max(${schema.feedRuns.startedAt})`,
  }).from(schema.feedRuns)
    .innerJoin(schema.tenants, eq(schema.tenants.id, schema.feedRuns.tenantId))
    .where(conds.length ? and(...conds) : undefined)
    .groupBy(schema.tenants.id, schema.tenants.name)
    .orderBy(desc(TOTAL_SEC));
  return rows.map((r) => ({ ...r, tenantName: null })) as ResourceUsageRow[];
}

/** Feed bazlı tüketim (müşteri adıyla) — "hangi feed pahalı". */
export async function feedResourceUsageByFeed(opts: { from?: Date; to?: Date } = {}): Promise<ResourceUsageRow[]> {
  const db = getDb();
  const conds = rangeConds(opts.from, opts.to);
  const rows = await db.select({
    key: schema.supplierFeeds.id,
    label: sql<string>`coalesce(${schema.supplierFeeds.name}, '—')`,
    tenantName: sql<string | null>`${schema.tenants.name}`,
    runs: RUNS, errorRuns: ERR_RUNS, totalSec: TOTAL_SEC, products: PRODUCTS, bytes: BYTES,
    lastRunAt: sql<Date | null>`max(${schema.feedRuns.startedAt})`,
  }).from(schema.feedRuns)
    .innerJoin(schema.supplierFeeds, eq(schema.supplierFeeds.id, schema.feedRuns.feedId))
    .leftJoin(schema.tenants, eq(schema.tenants.id, schema.feedRuns.tenantId))
    .where(conds.length ? and(...conds) : undefined)
    .groupBy(schema.supplierFeeds.id, schema.supplierFeeds.name, schema.tenants.name)
    .orderBy(desc(TOTAL_SEC));
  return rows as ResourceUsageRow[];
}

export async function purgeFeedRunsOlderThan(tenantId: string, days = 14): Promise<void> {
  const cutoff = new Date(Date.now() - days * 86400000);
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.feedRuns).where(lt(schema.feedRuns.startedAt, cutoff)); // events cascade
  });
}
