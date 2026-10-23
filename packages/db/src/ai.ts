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
  /** Müşteriye gösterilen tutar (görsel modellerde yönetim fiyatı). Verilmezse müşteri ekranı gerçek maliyeti gösterir. */
  billedUsd?: number | null;
  /** Fiyat (USD / 1M token) biliniyorsa doğrudan; yoksa katalogdan (ai_models) bulunur. */
  inputUsdPer1m?: number; outputUsdPer1m?: number;
}

/** Her AI isteğini loglar (başarısız/token'sız dahil); maliyeti modelin 1M token ücretinden hesaplar. */
export async function logAiUsage(input: LogAiUsageInput, db: Database = getDb()): Promise<void> {
  const known = input.inputUsdPer1m != null && input.outputUsdPer1m != null;
  const model = known ? null : await db.query.aiModels.findFirst({ where: eq(schema.aiModels.modelId, input.modelId) });
  const inRate = known ? input.inputUsdPer1m! : model ? Number(model.inputCostPer1m) : 0;
  const outRate = known ? input.outputUsdPer1m! : model ? Number(model.outputCostPer1m) : 0;
  const cost = (input.inputTokens / 1_000_000) * inRate + (input.outputTokens / 1_000_000) * outRate;
  await db.insert(schema.aiUsageLogs).values({
    userId: input.userId ?? null, tenantId: input.tenantId ?? null,
    feature: input.feature ?? null, status: input.status ?? "ok",
    provider: input.provider, modelId: input.modelId,
    inputTokens: input.inputTokens, outputTokens: input.outputTokens,
    costUsd: cost.toFixed(6),
    billedUsd: input.billedUsd != null && Number.isFinite(input.billedUsd) ? input.billedUsd.toFixed(6) : null,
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

// ── Müşteri paneli: Entegrasyonlar > AI Kullanımı (kendi harcaması; ai_usage_logs RLS'siz → tenant filtresi açık) ──
export interface TenantAiUsageGroup { key: string; requests: number; errors: number; inputTokens: number; outputTokens: number; costUsd: number; lastAt: string | null }
export interface TenantAiUsageLog {
  id: string; createdAt: string; email: string | null; feature: string | null; status: string; provider: string; modelId: string;
  inputTokens: number; outputTokens: number; costUsd: number;
}
export interface TenantAiUsageReport {
  totals: { requests: number; errors: number; inputTokens: number; outputTokens: number; costUsd: number; prevCostUsd: number; prevRequests: number };
  daily: { day: string; costUsd: number; requests: number; tokens: number }[];
  byFeature: TenantAiUsageGroup[]; byModel: (TenantAiUsageGroup & { provider: string })[]; byUser: TenantAiUsageGroup[];
  logs: TenantAiUsageLog[]; logTotal: number;
}

/** Son `days` gün (0 = tüm zamanlar): toplamlar + önceki dönem kıyası + günlük seri + özellik/model/kullanıcı kırılımı + sayfalı log. */
export async function tenantAiUsageReport(tenantId: string, q: { days: number; feature?: string; userId?: string; status?: string; page?: number; pageSize?: number }, db: Database = getDb()): Promise<TenantAiUsageReport> {
  const days = Math.max(0, Math.min(3650, Math.floor(q.days || 0)));
  const since = days ? sql`now() - make_interval(days => ${days})` : sql`'-infinity'::timestamptz`;
  const prevSince = days ? sql`now() - make_interval(days => ${days * 2})` : sql`'-infinity'::timestamptz`;
  const base = sql`l.tenant_id = ${tenantId}::uuid`;
  const filt = sql.join([
    base,
    q.feature ? (q.feature === "__none" ? sql`coalesce(l.feature, '') = ''` : sql`l.feature = ${q.feature}`) : sql`true`,
    q.userId ? sql`l.user_id = ${q.userId}::uuid` : sql`true`,
    q.status ? sql`l.status = ${q.status}` : sql`true`,
  ], sql` and `);
  const rows = <T>(r: unknown): T[] => ((r as { rows?: T[] }).rows ?? (r as T[]));
  const num = (v: unknown) => Number(v ?? 0) || 0;
  const agg = sql`count(*)::int requests, count(*) filter (where l.status <> 'ok')::int errors,
    coalesce(sum(l.input_tokens), 0)::bigint input_tokens, coalesce(sum(l.output_tokens), 0)::bigint output_tokens,
    coalesce(sum(coalesce(l.billed_usd, l.cost_usd)), 0)::float8 cost_usd, max(l.created_at) last_at`;
  const group = (r: Record<string, unknown>, key: string): TenantAiUsageGroup => ({
    key, requests: num(r.requests), errors: num(r.errors), inputTokens: num(r.input_tokens), outputTokens: num(r.output_tokens),
    costUsd: num(r.cost_usd), lastAt: r.last_at ? new Date(r.last_at as string).toISOString() : null,
  });

  const [t] = rows<Record<string, unknown>>(await db.execute(sql`select ${agg},
      (select coalesce(sum(coalesce(l.billed_usd, l.cost_usd)), 0)::float8 from ai_usage_logs l where ${filt} and l.created_at >= ${prevSince} and l.created_at < ${since}) prev_cost,
      (select count(*)::int from ai_usage_logs l where ${filt} and l.created_at >= ${prevSince} and l.created_at < ${since}) prev_req
    from ai_usage_logs l where ${filt} and l.created_at >= ${since}`));
  const span = days || 30;
  const daily = rows<Record<string, unknown>>(await db.execute(sql`
    with d as (select generate_series((now() at time zone 'Europe/Istanbul')::date - ${Math.min(span, 90) - 1}::int, (now() at time zone 'Europe/Istanbul')::date, interval '1 day')::date dd)
    select to_char(d.dd, 'YYYY-MM-DD') as day, coalesce(sum(coalesce(l.billed_usd, l.cost_usd)), 0)::float8 as cost, count(l.id)::int req, coalesce(sum(l.input_tokens + l.output_tokens), 0)::bigint tok
    from d left join ai_usage_logs l on (l.created_at at time zone 'Europe/Istanbul')::date = d.dd and ${filt}
      and l.created_at >= now() - make_interval(days => ${Math.min(span, 90) + 1})
    group by d.dd order by d.dd`)).map((r) => ({ day: String(r.day), costUsd: num(r.cost), requests: num(r.req), tokens: num(r.tok) }));
  const byFeature = rows<Record<string, unknown>>(await db.execute(sql`select coalesce(nullif(l.feature, ''), '__none') k, ${agg}
    from ai_usage_logs l where ${filt} and l.created_at >= ${since} group by 1 order by cost_usd desc, requests desc`)).map((r) => group(r, String(r.k)));
  const byModel = rows<Record<string, unknown>>(await db.execute(sql`select l.model_id k, l.provider, ${agg}
    from ai_usage_logs l where ${filt} and l.created_at >= ${since} group by 1, 2 order by cost_usd desc, requests desc`)).map((r) => ({ ...group(r, String(r.k)), provider: String(r.provider) }));
  const byUser = rows<Record<string, unknown>>(await db.execute(sql`select coalesce(u.email, 'Sistem (otomatik)') k, ${agg}
    from ai_usage_logs l left join users u on u.id = l.user_id where ${filt} and l.created_at >= ${since} group by 1 order by cost_usd desc, requests desc`)).map((r) => group(r, String(r.k)));
  const pageSize = Math.min(200, Math.max(10, q.pageSize ?? 50)), page = Math.max(0, q.page ?? 0);
  const logs = rows<Record<string, unknown>>(await db.execute(sql`select l.id, l.created_at, u.email, l.feature, l.status, l.provider, l.model_id,
      l.input_tokens, l.output_tokens, coalesce(l.billed_usd, l.cost_usd)::float8 cost
    from ai_usage_logs l left join users u on u.id = l.user_id where ${filt} and l.created_at >= ${since}
    order by l.created_at desc limit ${pageSize} offset ${page * pageSize}`)).map((r) => ({
      id: String(r.id), createdAt: new Date(r.created_at as string).toISOString(), email: (r.email as string) ?? null, feature: (r.feature as string) || null,
      status: String(r.status), provider: String(r.provider), modelId: String(r.model_id), inputTokens: num(r.input_tokens), outputTokens: num(r.output_tokens), costUsd: num(r.cost) }));
  return {
    totals: { requests: num(t?.requests), errors: num(t?.errors), inputTokens: num(t?.input_tokens), outputTokens: num(t?.output_tokens), costUsd: num(t?.cost_usd), prevCostUsd: num(t?.prev_cost), prevRequests: num(t?.prev_req) },
    daily, byFeature, byModel, byUser, logs, logTotal: num(t?.requests),
  };
}

/** Kullanıcı filtresi için: bu tenant'ta AI kullanmış kullanıcılar. */
export async function listTenantAiUsers(tenantId: string, db: Database = getDb()): Promise<{ id: string; email: string }[]> {
  const r = await db.execute(sql`select distinct u.id::text id, u.email from ai_usage_logs l join users u on u.id = l.user_id where l.tenant_id = ${tenantId}::uuid order by u.email`);
  const list = ((r as { rows?: { id: string; email: string }[] }).rows ?? (r as unknown as { id: string; email: string }[]));
  return list.map((x) => ({ id: String(x.id), email: String(x.email) }));
}

/** Yönetim: görsel üretimde gerçek maliyet vs müşteriye faturalanan (son N gün, başarılı istekler). */
export async function imageBillingSummary(days = 30, db: Database = getDb()): Promise<{ requests: number; costUsd: number; billedUsd: number }> {
  const rows = await db.execute(sql`select count(*)::int n, coalesce(sum(cost_usd), 0)::float8 cost, coalesce(sum(coalesce(billed_usd, cost_usd)), 0)::float8 billed
    from ai_usage_logs where status = 'ok' and feature in ('product_image', 'product_image_enhance', 'banner') and created_at >= now() - make_interval(days => ${days})`);
  const r = rows[0] as { n?: number; cost?: number; billed?: number } | undefined;
  return { requests: Number(r?.n ?? 0), costUsd: Number(r?.cost ?? 0), billedUsd: Number(r?.billed ?? 0) };
}
