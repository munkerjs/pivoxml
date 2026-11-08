// Affiliate Otopilot veri erişimi (0197). Her şey withTenant; yalnız worker cron'u `listDueAutopilots` tenant dışı okur (getDb).
import { and, desc, eq, inArray, or, sql, lte, isNull, gte } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

const A = schema.affiliateAutopilots;
const R = schema.affiliateAutopilotRuns;
const I = schema.affiliateAutopilotItems;

export type AutopilotRow = typeof A.$inferSelect;
export type AutopilotRunRow = typeof R.$inferSelect;
export type AutopilotItemRow = typeof I.$inferSelect;
export type AutopilotStatus = "active" | "paused" | "waiting" | "auto_paused";
export type AutopilotItemStatus = "candidate" | "approved" | "imported" | "verified" | "content" | "published" | "rejected" | "error";
export interface AutopilotEvent { at: string; level: "info" | "warn" | "error"; msg: string }
export interface AutopilotListRow extends AutopilotRow { channelName: string; storeUrl: string | null; counts: Record<string, number> }
export interface AutopilotCandidateInput { asin: string; title: string; image: string | null; source: string; score: number }

const MAX_EVENTS = 400;

export async function listAutopilots(tenantId: string): Promise<AutopilotListRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ a: A, channelName: schema.channels.name, storeUrl: schema.channels.storeUrl })
      .from(A).innerJoin(schema.channels, eq(schema.channels.id, A.channelId)).orderBy(desc(A.createdAt));
    const counts = await tx.select({ id: I.autopilotId, status: I.status, n: sql<number>`count(*)::int` }).from(I).groupBy(I.autopilotId, I.status);
    return rows.map((r) => ({
      ...r.a, channelName: r.channelName, storeUrl: r.storeUrl ?? null,
      counts: Object.fromEntries(counts.filter((c) => c.id === r.a.id).map((c) => [c.status, Number(c.n)])),
    }));
  });
}

export async function getAutopilot(tenantId: string, id: string): Promise<AutopilotRow | null> {
  return withTenant(tenantId, async (tx) => (await tx.select().from(A).where(eq(A.id, id)).limit(1))[0] ?? null);
}

export async function createAutopilot(tenantId: string, input: { channelId: string; topic: string; marketplace: string; lang: string; settings: Record<string, unknown> }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(A).values({ tenantId, ...input, status: "active", nextRunAt: new Date() }).returning({ id: A.id });
    return row;
  });
}

export async function updateAutopilot(tenantId: string, id: string, patch: Partial<Pick<AutopilotRow,
  "status" | "settings" | "plan" | "state" | "pauseReason" | "lastError" | "failStreak" | "lastRunAt" | "nextRunAt" | "topic">>): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(A).set({ ...patch, updatedAt: new Date() }).where(eq(A.id, id)));
}

/** Yalnız otomasyon kayıtları silinir; aktarılan ürünler ve sitedeki yayınlar yerinde kalır. */
export async function deleteAutopilot(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(A).where(eq(A.id, id)));
}

/** Tümünü durdur / başlat. Başlatırken yalnız elle ya da hatayla duranlar döner; bütçe bekleyenler ay başını bekler. */
export async function setAllAutopilotsStatus(tenantId: string, action: "pause" | "resume"): Promise<void> {
  await withTenant(tenantId, (tx) => action === "pause"
    ? tx.update(A).set({ status: "paused", pauseReason: null, updatedAt: new Date() }).where(inArray(A.status, ["active", "waiting", "auto_paused"]))
    : tx.update(A).set({ status: "active", pauseReason: null, failStreak: 0, nextRunAt: new Date(), updatedAt: new Date() }).where(inArray(A.status, ["paused", "auto_paused"])));
}

// ── Çalışmalar ──────────────────────────────────────────────────────────────

/** Yeni çalışma açar; yarıda kalmış eski çalışmaları "kesildi" diye kapatır (deploy / yeniden başlama). */
export async function startAutopilotRun(tenantId: string, autopilotId: string, trigger: string): Promise<string> {
  return withTenant(tenantId, async (tx) => {
    await tx.update(R).set({ status: "interrupted", finishedAt: new Date(), stopReason: "İşçi yeniden başladı; kaldığı yerden devam edildi." })
      .where(and(eq(R.autopilotId, autopilotId), eq(R.status, "running")));
    const [row] = await tx.insert(R).values({ tenantId, autopilotId, trigger }).returning({ id: R.id });
    return row.id;
  });
}

/** Harcamayı anında yazar: iş yarıda kesilse de aylık bütçe doğru kalır. */
export async function bumpAutopilotRun(tenantId: string, runId: string, spend: { credits?: number; aiCalls?: number }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(R).set({ credits: sql`${R.credits} + ${spend.credits ?? 0}`, aiCalls: sql`${R.aiCalls} + ${spend.aiCalls ?? 0}` }).where(eq(R.id, runId)));
}

export async function logAutopilotEvent(tenantId: string, runId: string, ev: AutopilotEvent): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(R).set({ events: sql`${R.events} || ${JSON.stringify([ev])}::jsonb` })
    .where(and(eq(R.id, runId), sql`jsonb_array_length(${R.events}) < ${MAX_EVENTS}`)));
}

export async function finishAutopilotRun(tenantId: string, runId: string, input: { status: string; stats: Record<string, number>; stopReason?: string | null }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(R).set({ status: input.status, stats: input.stats, stopReason: input.stopReason ?? null, finishedAt: new Date() }).where(eq(R.id, runId)));
}

export async function autopilotMonthUsage(tenantId: string, autopilotId: string, since: Date): Promise<{ credits: number; aiCalls: number }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ credits: sql<number>`coalesce(sum(${R.credits}), 0)::int`, aiCalls: sql<number>`coalesce(sum(${R.aiCalls}), 0)::int` })
      .from(R).where(and(eq(R.autopilotId, autopilotId), gte(R.startedAt, since)));
    return { credits: Number(row?.credits ?? 0), aiCalls: Number(row?.aiCalls ?? 0) };
  });
}

export async function listRecentAutopilotRuns(tenantId: string, autopilotId: string, limit = 10): Promise<AutopilotRunRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(R).where(eq(R.autopilotId, autopilotId)).orderBy(desc(R.startedAt)).limit(limit));
}

// ── Ürün adayları ───────────────────────────────────────────────────────────

/** Görülmüş ASIN'e dokunmaz (reddedilen ürün her keşifte yeniden yargılanmaz). Dönen: yeni aday sayısı. */
export async function upsertAutopilotCandidates(tenantId: string, autopilotId: string, items: AutopilotCandidateInput[]): Promise<number> {
  if (!items.length) return 0;
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.insert(I).values(items.map((i) => ({ tenantId, autopilotId, asin: i.asin, title: i.title, image: i.image, source: i.source, score: String(i.score) })))
      .onConflictDoNothing({ target: [I.autopilotId, I.asin] }).returning({ id: I.id });
    return rows.length;
  });
}

/** Sıradaki ürünler: bekleme süresi dolmuş, puanı yüksek olan önce. */
export async function listAutopilotItems(tenantId: string, autopilotId: string, statuses: AutopilotItemStatus[], limit: number): Promise<AutopilotItemRow[]> {
  if (limit <= 0) return [];
  return withTenant(tenantId, (tx) => tx.select().from(I)
    .where(and(eq(I.autopilotId, autopilotId), inArray(I.status, statuses), or(isNull(I.nextAttemptAt), lte(I.nextAttemptAt, new Date()))))
    .orderBy(desc(I.score), I.createdAt).limit(limit));
}

export async function updateAutopilotItem(tenantId: string, itemId: string, patch: Partial<Pick<AutopilotItemRow,
  "status" | "errorFrom" | "productId" | "niche" | "preexisting" | "attempts" | "nextAttemptAt" | "rejectReason" | "lastError" | "publishedAt">>): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(I).set({ ...patch, updatedAt: new Date() }).where(eq(I.id, itemId)));
}

export async function countAutopilotItems(tenantId: string, autopilotId: string): Promise<Record<string, number>> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ status: I.status, n: sql<number>`count(*)::int` }).from(I).where(eq(I.autopilotId, autopilotId)).groupBy(I.status);
    return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
  });
}

export async function countAutopilotPublishedSince(tenantId: string, autopilotId: string, since: Date): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(I).where(and(eq(I.autopilotId, autopilotId), gte(I.publishedAt, since)));
    return Number(row?.n ?? 0);
  });
}

export async function listAutopilotBlogItems(tenantId: string, autopilotId: string): Promise<{ id: string; productId: string; niche: string[]; articleCount: number }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ id: I.id, productId: I.productId, niche: I.niche, articleCount: I.articleCount }).from(I)
      .where(and(eq(I.autopilotId, autopilotId), eq(I.status, "published"), sql`${I.productId} is not null`)).orderBy(desc(I.score)).limit(500);
    return rows.map((r) => ({ id: r.id, productId: r.productId!, niche: r.niche, articleCount: r.articleCount }));
  });
}

export async function markAutopilotItemsInArticle(tenantId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await withTenant(tenantId, (tx) => tx.update(I).set({ articleCount: sql`${I.articleCount} + 1` }).where(inArray(I.id, ids)));
}

/** Hata alan ürünleri kaldıkları aşamaya geri koyar. */
export async function retryAutopilotErrors(tenantId: string, autopilotId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.update(I).set({ status: sql`coalesce(${I.errorFrom}, 'approved')`, errorFrom: null, attempts: 0, nextAttemptAt: null, lastError: null, updatedAt: new Date() })
      .where(and(eq(I.autopilotId, autopilotId), eq(I.status, "error"))).returning({ id: I.id });
    return rows.length;
  });
}

export async function listAutopilotItemsForView(tenantId: string, autopilotId: string, limit = 500): Promise<AutopilotItemRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(I).where(eq(I.autopilotId, autopilotId)).orderBy(desc(I.updatedAt)).limit(limit));
}

// ── Worker cron'u (tenant dışı okuma) ───────────────────────────────────────

export async function listDueAutopilots(): Promise<{ tenantId: string; id: string }[]> {
  const rows = (await getDb().execute(sql`select tenant_id, id from affiliate_autopilots where status in ('active', 'waiting') and next_run_at is not null and next_run_at <= now() order by next_run_at limit 100`)) as unknown as { tenant_id: string; id: string }[];
  return rows.map((r) => ({ tenantId: String(r.tenant_id), id: String(r.id) }));
}
