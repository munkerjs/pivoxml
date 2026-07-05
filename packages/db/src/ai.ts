import { asc, count, desc, eq, inArray, sql } from "drizzle-orm";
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
  provider: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
}

/** Kullanımı loglar; maliyeti ilgili modelin 1M token başına ücretlerinden hesaplar. */
export async function logAiUsage(input: LogAiUsageInput, db: Database = getDb()): Promise<void> {
  const model = await db.query.aiModels.findFirst({ where: eq(schema.aiModels.modelId, input.modelId) });
  const inRate = model ? Number(model.inputCostPer1m) : 0;
  const outRate = model ? Number(model.outputCostPer1m) : 0;
  const cost = (input.inputTokens / 1_000_000) * inRate + (input.outputTokens / 1_000_000) * outRate;
  await db.insert(schema.aiUsageLogs).values({
    userId: input.userId ?? null, tenantId: input.tenantId ?? null,
    provider: input.provider, modelId: input.modelId,
    inputTokens: input.inputTokens, outputTokens: input.outputTokens,
    costUsd: cost.toFixed(6),
  });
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
