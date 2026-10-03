import { and, asc, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export type AiProviderKind = "anthropic" | "openai" | "gemini";

export interface AiModelRow {
  id: string;
  provider: AiProviderKind;
  modelId: string;
  label: string;
  inputCostPer1m: string;
  outputCostPer1m: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AiModelInput {
  provider: AiProviderKind;
  modelId: string;
  label: string;
  inputCostPer1m: string;
  outputCostPer1m: string;
  isActive?: boolean;
}

export async function createAiModel(input: AiModelInput, db: Database = getDb()): Promise<AiModelRow> {
  const [row] = await db.insert(schema.aiModels).values({
    provider: input.provider, modelId: input.modelId, label: input.label,
    inputCostPer1m: input.inputCostPer1m, outputCostPer1m: input.outputCostPer1m, isActive: input.isActive ?? true,
  }).returning();
  return row as AiModelRow;
}

export async function updateAiModel(id: string, patch: Partial<AiModelInput>, db: Database = getDb()): Promise<void> {
  const set: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ["provider", "modelId", "label", "inputCostPer1m", "outputCostPer1m", "isActive"] as const) {
    if (patch[k] !== undefined) set[k] = patch[k];
  }
  await db.update(schema.aiModels).set(set).where(eq(schema.aiModels.id, id));
}

export async function getAiModel(id: string, db: Database = getDb()): Promise<AiModelRow | undefined> {
  const row = await db.query.aiModels.findFirst({ where: eq(schema.aiModels.id, id) });
  return row as AiModelRow | undefined;
}

export async function listAiModels(db: Database = getDb()): Promise<AiModelRow[]> {
  const rows = await db.select().from(schema.aiModels).orderBy(asc(schema.aiModels.provider), asc(schema.aiModels.modelId));
  return rows as AiModelRow[];
}

export async function deleteAiModels(ids: string[], db: Database = getDb()): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(schema.aiModels).where(inArray(schema.aiModels.id, ids));
}

export interface LogAiUsageInput {
  userId?: string | null;
  tenantId?: string | null;
  feature?: string | null;   // blog/analiz/görünürlük/görsel/taksonomi/vb.
  status?: string;           // 'ok' | 'error'
  provider: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
}

/** Her AI isteğini loglar (başarısız/token'sız dahil); maliyeti modelin 1M token ücretinden hesaplar. */
export async function logAiUsage(input: LogAiUsageInput, db: Database = getDb()): Promise<void> {
  const model = await db.query.aiModels.findFirst({ where: eq(schema.aiModels.modelId, input.modelId) });
  const inRate = model ? Number(model.inputCostPer1m) : 0;
  const outRate = model ? Number(model.outputCostPer1m) : 0;
  const cost = (input.inputTokens / 1_000_000) * inRate + (input.outputTokens / 1_000_000) * outRate;
  await db.insert(schema.aiUsageLogs).values({
    userId: input.userId ?? null, tenantId: input.tenantId ?? null,
    feature: input.feature ?? null, status: input.status ?? "ok",
    provider: input.provider, modelId: input.modelId,
    inputTokens: input.inputTokens, outputTokens: input.outputTokens,
    costUsd: cost.toFixed(6),
  });
}

/** Aylık paket kotası: rezerve SEO/asistan çağrıları ve diğer başarılı AI çağrıları.
 * Rezervasyon sonrası yazılan telemetry logu aynı çağrıyı ikinci kez saymaz. */
export async function countAiRequestsThisMonth(tenantId: string, db: Database = getDb()): Promise<number> {
  const result = await db.execute(sql`select (
    (select count(*) from seo_calls where tenant_id=${tenantId}::uuid and created_at>=date_trunc('month',now())) +
    (select count(*) from growth_runs where tenant_id=${tenantId}::uuid and reserved_usd>0 and created_at>=date_trunc('month',now())) +
    (select count(*) from assistant_ai_calls where tenant_id=${tenantId}::uuid and created_at>=date_trunc('month',now())) +
    (select count(*) from ai_usage_logs where tenant_id=${tenantId}::uuid and status='ok'
      and created_at>=date_trunc('month',now()) and coalesce(feature,'') not in ('seo-analysis','seo-generation','assistant','growth-analysis','growth-image'))
  ) as n`);
  return Number(result[0]?.n ?? 0);
}

export interface AiUsageRow {
  id: string; tenantName: string | null; email: string | null; feature: string | null; status: string;
  provider: string; modelId: string; inputTokens: number; outputTokens: number; costUsd: string; createdAt: Date;
}
export interface AiUsagePageQuery { pageIndex: number; pageSize: number; tenantId?: string; status?: string; feature?: string }

/** Tüm AI isteklerinin sayfalı logu (admin). */
export async function listAiUsagePage(q: AiUsagePageQuery, db: Database = getDb()): Promise<{ rows: AiUsageRow[]; total: number }> {
  const conds = [];
  if (q.tenantId) conds.push(eq(schema.aiUsageLogs.tenantId, q.tenantId));
  if (q.status) conds.push(eq(schema.aiUsageLogs.status, q.status));
  if (q.feature) conds.push(eq(schema.aiUsageLogs.feature, q.feature));
  const where = conds.length ? and(...conds) : undefined;
  const [{ value: total }] = await db.select({ value: count() }).from(schema.aiUsageLogs).where(where);
  const rows = await db.select({
    id: schema.aiUsageLogs.id, tenantName: schema.tenants.name, email: schema.users.email,
    feature: schema.aiUsageLogs.feature, status: schema.aiUsageLogs.status,
    provider: schema.aiUsageLogs.provider, modelId: schema.aiUsageLogs.modelId,
    inputTokens: schema.aiUsageLogs.inputTokens, outputTokens: schema.aiUsageLogs.outputTokens,
    costUsd: schema.aiUsageLogs.costUsd, createdAt: schema.aiUsageLogs.createdAt,
  }).from(schema.aiUsageLogs)
    .leftJoin(schema.tenants, eq(schema.tenants.id, schema.aiUsageLogs.tenantId))
    .leftJoin(schema.users, eq(schema.users.id, schema.aiUsageLogs.userId))
    .where(where).orderBy(desc(schema.aiUsageLogs.createdAt)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  return { rows: rows as AiUsageRow[], total: Number(total) };
}

export async function getAiTotalCostUsd(db: Database = getDb()): Promise<number> {
  const [{ total }] = await db.select({ total: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)` }).from(schema.aiUsageLogs);
  return Number(total);
}

export interface AiUsageRecentRow {
  id: string; email: string | null; provider: string; modelId: string;
  inputTokens: number; outputTokens: number; costUsd: string; createdAt: Date;
}

export async function listAiUsageRecent(limit = 20, db: Database = getDb()): Promise<AiUsageRecentRow[]> {
  const rows = await db.select({
    id: schema.aiUsageLogs.id, email: schema.users.email, provider: schema.aiUsageLogs.provider,
    modelId: schema.aiUsageLogs.modelId, inputTokens: schema.aiUsageLogs.inputTokens,
    outputTokens: schema.aiUsageLogs.outputTokens, costUsd: schema.aiUsageLogs.costUsd, createdAt: schema.aiUsageLogs.createdAt,
  }).from(schema.aiUsageLogs)
    .leftJoin(schema.users, eq(schema.users.id, schema.aiUsageLogs.userId))
    .orderBy(desc(schema.aiUsageLogs.createdAt)).limit(limit);
  return rows as AiUsageRecentRow[];
}

export interface AiCostByModel { modelId: string; total: string; count: number }

export async function costByModel(db: Database = getDb()): Promise<AiCostByModel[]> {
  const rows = await db.select({
    modelId: schema.aiUsageLogs.modelId,
    total: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`,
    count: count(),
  }).from(schema.aiUsageLogs).groupBy(schema.aiUsageLogs.modelId);
  return rows as AiCostByModel[];
}

export interface AiCostByTenant {
  tenantId: string | null; tenantName: string | null;
  total: string; inputTokens: number; outputTokens: number; count: number;
}

export interface AiDailyPoint { day: string; costUsd: number; inputTokens: number; outputTokens: number; count: number }

/** Bir tenant'ın son N günlük AI harcaması, güne göre gruplu (kontrol paneli grafiği). */
export async function aiUsageDailyForTenant(tenantId: string, days = 30, db: Database = getDb()): Promise<AiDailyPoint[]> {
  const since = new Date(Date.now() - days * 86_400_000);
  const dayExpr = sql<string>`to_char(${schema.aiUsageLogs.createdAt}, 'YYYY-MM-DD')`;
  const rows = await db.select({
    day: dayExpr,
    costUsd: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`,
    inputTokens: sql<number>`coalesce(sum(${schema.aiUsageLogs.inputTokens}),0)::int`,
    outputTokens: sql<number>`coalesce(sum(${schema.aiUsageLogs.outputTokens}),0)::int`,
    count: count(),
  }).from(schema.aiUsageLogs)
    .where(and(eq(schema.aiUsageLogs.tenantId, tenantId), gte(schema.aiUsageLogs.createdAt, since)))
    .groupBy(dayExpr).orderBy(dayExpr);
  return rows.map((r) => ({ day: r.day, costUsd: Number(r.costUsd), inputTokens: r.inputTokens, outputTokens: r.outputTokens, count: r.count }));
}

/** Bir tenant'ın model bazında AI harcaması (kontrol paneli grafiği). */
export async function aiCostByModelForTenant(tenantId: string, db: Database = getDb()): Promise<AiCostByModel[]> {
  const rows = await db.select({
    modelId: schema.aiUsageLogs.modelId,
    total: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`,
    count: count(),
  }).from(schema.aiUsageLogs)
    .where(eq(schema.aiUsageLogs.tenantId, tenantId))
    .groupBy(schema.aiUsageLogs.modelId)
    .orderBy(desc(sql`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`));
  return rows as AiCostByModel[];
}

/** Müşteri (tenant) bazında AI harcaması — kim ne kadar token/maliyet tüketmiş. Platform-admin raporu. */
export async function costByTenant(db: Database = getDb()): Promise<AiCostByTenant[]> {
  const rows = await db.select({
    tenantId: schema.aiUsageLogs.tenantId,
    tenantName: schema.tenants.name,
    total: sql<string>`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`,
    inputTokens: sql<number>`coalesce(sum(${schema.aiUsageLogs.inputTokens}),0)::int`,
    outputTokens: sql<number>`coalesce(sum(${schema.aiUsageLogs.outputTokens}),0)::int`,
    count: count(),
  }).from(schema.aiUsageLogs)
    .leftJoin(schema.tenants, eq(schema.tenants.id, schema.aiUsageLogs.tenantId))
    .groupBy(schema.aiUsageLogs.tenantId, schema.tenants.name)
    .orderBy(desc(sql`coalesce(sum(${schema.aiUsageLogs.costUsd}),0)`));
  return rows as AiCostByTenant[];
}
