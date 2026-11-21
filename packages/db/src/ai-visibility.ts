import { and, asc, desc, eq, sql } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

export interface VisibilityTargetRow {
  id: string; channelId: string; channelName: string; domain: string; brandAliases: string[];
  enabled: boolean; weekly: boolean; lastRunAt: Date | null;
  latestPresence: number | null; latestCitation: number | null; latestRunAt: Date | null;
  /** Son ölçüm (başarılı ya da hatalı) durumu + hata metni; soru sayısı (açık/toplam). */
  lastStatus: string | null; lastError: string | null; lastAttemptAt: Date | null; promptCount: number; enabledPromptCount: number;
}
export interface VisibilityPromptRow { id: string; text: string; enabled: boolean }
export interface VisibilityRunRow {
  id: string; trigger: string; status: string; promptCount: number;
  presenceRate: string | null; citationRate: string | null;
  perEngine: Record<string, { presence: number; citation: number }>; startedAt: Date; finishedAt: Date | null;
  errorMessage: string | null;
}
export interface VisibilityResultRow { id: string; promptId: string | null; engine: string; mentioned: boolean; cited: boolean; citations: string[]; excerpt: string }
export interface VisibilityTrendPoint { week: string; presence: number; citation: number }

const readRows = (rows: unknown): Record<string, unknown>[] => {
  const list = (rows as { rows?: unknown[] }).rows ?? (rows as unknown[]);
  return list as Record<string, unknown>[];
};

// ————————————————————————————— Hedef CRUD —————————————————————————————

/** Hedefler + kanal adı + en son BAŞARILI run'ın oranları. */
export async function listVisibilityTargets(tenantId: string): Promise<VisibilityTargetRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select t.id, t.channel_id, c.name as channel_name, t.domain, t.brand_aliases, t.enabled, t.weekly, t.last_run_at,
        lr.presence_rate as latest_presence, lr.citation_rate as latest_citation, lr.started_at as latest_run_at,
        la.status as last_status, la.error_message as last_error, la.started_at as last_attempt_at,
        (select count(*) from ai_visibility_prompts p where p.target_id = t.id)::int as prompt_count,
        (select count(*) from ai_visibility_prompts p where p.target_id = t.id and p.enabled)::int as enabled_prompt_count
      from ai_visibility_targets t
      join channels c on c.id = t.channel_id
      left join lateral (
        select presence_rate, citation_rate, started_at from ai_visibility_runs r
        where r.target_id = t.id and r.status = 'success' order by r.started_at desc limit 1
      ) lr on true
      left join lateral (
        select status, error_message, started_at from ai_visibility_runs r
        where r.target_id = t.id order by r.started_at desc limit 1
      ) la on true
      order by c.name
    `);
    return readRows(rows).map((r) => ({
      id: String(r.id), channelId: String(r.channel_id), channelName: String(r.channel_name), domain: String(r.domain ?? ""),
      brandAliases: (r.brand_aliases as string[]) ?? [], enabled: !!r.enabled, weekly: !!r.weekly,
      lastRunAt: r.last_run_at ? new Date(r.last_run_at as string) : null,
      latestPresence: r.latest_presence != null ? Number(r.latest_presence) : null,
      latestCitation: r.latest_citation != null ? Number(r.latest_citation) : null,
      latestRunAt: r.latest_run_at ? new Date(r.latest_run_at as string) : null,
      lastStatus: (r.last_status as string) ?? null, lastError: (r.last_error as string) ?? null,
      lastAttemptAt: r.last_attempt_at ? new Date(r.last_attempt_at as string) : null,
      promptCount: Number(r.prompt_count) || 0, enabledPromptCount: Number(r.enabled_prompt_count) || 0,
    }));
  });
}

export async function getVisibilityTarget(tenantId: string, id: string): Promise<VisibilityTargetRow | null> {
  const all = await listVisibilityTargets(tenantId);
  return all.find((t) => t.id === id) ?? null;
}

export async function createVisibilityTarget(tenantId: string, input: { channelId: string; domain: string; brandAliases: string[] }): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.aiVisibilityTargets).values({
      tenantId, channelId: input.channelId, domain: input.domain, brandAliases: input.brandAliases,
    }).returning({ id: schema.aiVisibilityTargets.id });
    return r.id;
  });
}

/** AI Görünürlük hedef (site) sayısı — paket limiti (maxAiVisibilityTargets) için. */
export async function countVisibilityTargets(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`select count(*)::int as n from ai_visibility_targets`);
    return Number(readRows(rows)[0]?.n ?? 0);
  });
}

export async function updateVisibilityTarget(tenantId: string, id: string, patch: { brandAliases?: string[]; enabled?: boolean; weekly?: boolean }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.aiVisibilityTargets).set({ ...patch, updatedAt: new Date() }).where(eq(schema.aiVisibilityTargets.id, id)));
}

export async function deleteVisibilityTarget(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.aiVisibilityTargets).where(eq(schema.aiVisibilityTargets.id, id)));
}

export async function setVisibilityLastRun(tenantId: string, id: string, at: Date): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.aiVisibilityTargets).set({ lastRunAt: at, updatedAt: new Date() }).where(eq(schema.aiVisibilityTargets.id, id)));
}

// ————————————————————————————— Prompt CRUD —————————————————————————————

export async function listVisibilityPrompts(tenantId: string, targetId: string): Promise<VisibilityPromptRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: schema.aiVisibilityPrompts.id, text: schema.aiVisibilityPrompts.text, enabled: schema.aiVisibilityPrompts.enabled })
      .from(schema.aiVisibilityPrompts).where(eq(schema.aiVisibilityPrompts.targetId, targetId)).orderBy(asc(schema.aiVisibilityPrompts.createdAt));
    return rows;
  });
}

export async function addVisibilityPrompts(tenantId: string, targetId: string, texts: string[]): Promise<void> {
  const clean = texts.map((t) => t.trim()).filter(Boolean);
  if (clean.length === 0) return;
  await withTenant(tenantId, (tx) => tx.insert(schema.aiVisibilityPrompts).values(clean.map((text) => ({ tenantId, targetId, text }))));
}

export async function updateVisibilityPrompt(tenantId: string, id: string, patch: { text?: string; enabled?: boolean }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.aiVisibilityPrompts).set(patch).where(eq(schema.aiVisibilityPrompts.id, id)));
}

export async function deleteVisibilityPrompt(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.aiVisibilityPrompts).where(eq(schema.aiVisibilityPrompts.id, id)));
}

// ————————————————————————————— Run + results —————————————————————————————

export async function createVisibilityRun(tenantId: string, targetId: string, trigger: string, promptCount: number): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.aiVisibilityRuns).values({ tenantId, targetId, trigger, promptCount, status: "running" }).returning({ id: schema.aiVisibilityRuns.id });
    return r.id;
  });
}

export async function insertVisibilityResults(tenantId: string, runId: string, rows: Omit<VisibilityResultRow, "id">[]): Promise<void> {
  if (rows.length === 0) return;
  await withTenant(tenantId, (tx) => tx.insert(schema.aiVisibilityResults).values(rows.map((r) => ({
    tenantId, runId, promptId: r.promptId, engine: r.engine, mentioned: r.mentioned, cited: r.cited, citations: r.citations, excerpt: r.excerpt,
  }))));
}

export async function finishVisibilityRun(tenantId: string, runId: string, patch: { status: string; presenceRate?: number; citationRate?: number; perEngine?: Record<string, { presence: number; citation: number }>; errorMessage?: string }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.aiVisibilityRuns).set({
    status: patch.status,
    presenceRate: patch.presenceRate != null ? patch.presenceRate.toFixed(2) : undefined,
    citationRate: patch.citationRate != null ? patch.citationRate.toFixed(2) : undefined,
    perEngine: patch.perEngine ?? undefined,
    errorMessage: patch.errorMessage ?? null,
    finishedAt: new Date(),
  }).where(eq(schema.aiVisibilityRuns.id, runId)));
}

export async function listVisibilityRuns(tenantId: string, targetId: string, limit = 20): Promise<VisibilityRunRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({
      id: schema.aiVisibilityRuns.id, trigger: schema.aiVisibilityRuns.trigger, status: schema.aiVisibilityRuns.status,
      promptCount: schema.aiVisibilityRuns.promptCount, presenceRate: schema.aiVisibilityRuns.presenceRate,
      citationRate: schema.aiVisibilityRuns.citationRate, perEngine: schema.aiVisibilityRuns.perEngine,
      startedAt: schema.aiVisibilityRuns.startedAt, finishedAt: schema.aiVisibilityRuns.finishedAt,
      errorMessage: schema.aiVisibilityRuns.errorMessage,
    }).from(schema.aiVisibilityRuns).where(eq(schema.aiVisibilityRuns.targetId, targetId)).orderBy(desc(schema.aiVisibilityRuns.startedAt)).limit(limit);
    return rows as VisibilityRunRow[];
  });
}

/** Son BAŞARILI run + sonuç satırları (detay tablosu için). */
export async function getLatestRunResults(tenantId: string, targetId: string): Promise<{ run: VisibilityRunRow | null; results: VisibilityResultRow[] }> {
  return withTenant(tenantId, async (tx) => {
    const [run] = await tx.select({
      id: schema.aiVisibilityRuns.id, trigger: schema.aiVisibilityRuns.trigger, status: schema.aiVisibilityRuns.status,
      promptCount: schema.aiVisibilityRuns.promptCount, presenceRate: schema.aiVisibilityRuns.presenceRate,
      citationRate: schema.aiVisibilityRuns.citationRate, perEngine: schema.aiVisibilityRuns.perEngine,
      startedAt: schema.aiVisibilityRuns.startedAt, finishedAt: schema.aiVisibilityRuns.finishedAt,
      errorMessage: schema.aiVisibilityRuns.errorMessage,
    }).from(schema.aiVisibilityRuns).where(and(eq(schema.aiVisibilityRuns.targetId, targetId), eq(schema.aiVisibilityRuns.status, "success"))).orderBy(desc(schema.aiVisibilityRuns.startedAt)).limit(1);
    if (!run) return { run: null, results: [] };
    const results = await tx.select({
      id: schema.aiVisibilityResults.id, promptId: schema.aiVisibilityResults.promptId, engine: schema.aiVisibilityResults.engine,
      mentioned: schema.aiVisibilityResults.mentioned, cited: schema.aiVisibilityResults.cited,
      citations: schema.aiVisibilityResults.citations, excerpt: schema.aiVisibilityResults.excerpt,
    }).from(schema.aiVisibilityResults).where(eq(schema.aiVisibilityResults.runId, run.id));
    return { run: run as VisibilityRunRow, results: results as VisibilityResultRow[] };
  });
}

/** Haftalık trend: her hafta (başarılı run'ların ortalaması). */
export async function visibilityTrend(tenantId: string, targetId: string, weeks = 12): Promise<VisibilityTrendPoint[]> {
  return withTenant(tenantId, async (tx) => {
    const since = new Date(Date.now() - weeks * 7 * 86_400_000).toISOString();
    const rows = await tx.execute(sql`
      select to_char(date_trunc('week', started_at), 'YYYY-MM-DD') as week,
        round(avg(presence_rate)::numeric, 2) as presence, round(avg(citation_rate)::numeric, 2) as citation
      from ai_visibility_runs
      where target_id = ${targetId} and status = 'success' and started_at >= ${since}::timestamptz
      group by date_trunc('week', started_at) order by week
    `);
    return readRows(rows).map((r) => ({ week: String(r.week), presence: Number(r.presence ?? 0), citation: Number(r.citation ?? 0) }));
  });
}

// ————————————————————————————— Zamanlayıcı (worker) —————————————————————————————

/** Haftalık otomatik açık, aktif hedefler — RLS'siz (tüm tenantlar). */
export async function listScheduledVisibilityTargets(): Promise<{ id: string; tenantId: string; lastRunAt: Date | null }[]> {
  return getDb().select({ id: schema.aiVisibilityTargets.id, tenantId: schema.aiVisibilityTargets.tenantId, lastRunAt: schema.aiVisibilityTargets.lastRunAt })
    .from(schema.aiVisibilityTargets).where(and(eq(schema.aiVisibilityTargets.enabled, true), eq(schema.aiVisibilityTargets.weekly, true)));
}

/** Sitede yayındaki ürünlerin en yaygın kategorileri (otomatik soru üretimi için). Kategori yolu "A,B,C" ya da "A > B > C";
 *  ikinci düzey (ör. "Boya", "Kalem") kullanılır — yaprak çok dar, kök çok geniş. */
export async function topCategoriesForChannel(tenantId: string, channelId: string, limit = 3): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute(sql`
      select m.category, count(*)::int n from msc_publications p join master_stock_cards m on m.id = p.msc_id
      where p.channel_id = ${channelId}::uuid and p.status = 'published' and m.deleted_at is null and coalesce(m.category, '') <> ''
      group by 1 order by 2 desc limit 200`);
    return pickCategoryNames(readRows(rows).map((r) => ({ path: String(r.category), n: Number(r.n) || 0 })), limit);
  });
}

/** Saf: kategori yollarından en yaygın ikinci düzey adları (tekil, sayıya göre). */
export function pickCategoryNames(rows: { path: string; n: number }[], limit = 3): string[] {
  const count = new Map<string, number>();
  for (const r of rows) {
    const parts = r.path.split(/\s*(?:>|,|\/|\|)\s*/).map((x) => x.trim()).filter(Boolean);
    const name = parts[1] ?? parts[0];
    if (name) count.set(name, (count.get(name) ?? 0) + r.n);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([k]) => k);
}
