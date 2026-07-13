"use server";
import * as cron from "cron-parser";
import { listScheduledFeedsAdmin, setFeedScheduleStatus, getFeedTenant, listScheduledFeeds, listScheduledTargets, listScheduledBlogPlans, listScheduledVisibilityTargets, listBlogPlansAdmin, getTenantNames, requestCancelLatestRun, type BlogPlanAdminRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { feedQueue, connection, WORKER_HEARTBEAT_KEY, enqueueFeedRun } from "@/lib/feeds/queue";
import { scrapeQueue } from "@/lib/scraper/queue";
import { blogQueue } from "@/lib/blog/queue";
import { visibilityQueue } from "@/lib/aiVisibility/queue";
import type { Queue } from "bullmq";

/* eslint-disable @typescript-eslint/no-explicit-any */
const QUEUE_REG: { key: string; label: string; q: Queue<any> }[] = [
  { key: "feed", label: "Feed Senkron", q: feedQueue },
  { key: "scrape", label: "Rakip Scrape", q: scrapeQueue },
  { key: "blog", label: "Blog Üretim", q: blogQueue },
  { key: "visibility", label: "AI Görünürlük", q: visibilityQueue },
];
/* eslint-enable @typescript-eslint/no-explicit-any */
const byKey = (key: string) => QUEUE_REG.find((r) => r.key === key)?.q;

export interface QueueCard { key: string; label: string; counts: Record<string, number>; paused: boolean }
export interface MobeseOverview {
  worker: { alive: boolean; lastBeat: number | null };
  queues: QueueCard[];
  totals: { waiting: number; active: number; delayed: number; failed: number };
  scheduled: { feeds: number; scrape: number; blog: number; visibility: number };
}

/** Mobese: worker canlılığı + tüm kuyrukların sayaçları + zamanlı iş sayıları. */
export async function getMobeseOverview(): Promise<MobeseOverview> {
  await requirePlatformAdmin();
  let workerLastBeat: number | null = null;
  try { const v = await connection.get(WORKER_HEARTBEAT_KEY); workerLastBeat = v ? Number(v) : null; } catch { /* redis yok */ }
  const queues: QueueCard[] = await Promise.all(QUEUE_REG.map(async ({ key, label, q }) => {
    const counts = await q.getJobCounts("waiting", "active", "completed", "failed", "delayed", "paused");
    return { key, label, counts: counts as Record<string, number>, paused: await q.isPaused() };
  }));
  const sum = (s: string) => queues.reduce((a, x) => a + (x.counts[s] ?? 0), 0);
  const [f, sc, bl, vi] = await Promise.all([listScheduledFeeds(), listScheduledTargets(), listScheduledBlogPlans(), listScheduledVisibilityTargets()]);
  return {
    worker: { alive: workerLastBeat != null && Date.now() - workerLastBeat < 35_000, lastBeat: workerLastBeat },
    queues,
    totals: { waiting: sum("waiting"), active: sum("active"), delayed: sum("delayed"), failed: sum("failed") },
    scheduled: { feeds: f.length, scrape: sc.length, blog: bl.length, visibility: vi.length },
  };
}

/** Belirli kuyruğu duraklat/devam ettir. */
export async function pauseQueue(key: string, paused: boolean): Promise<{ ok: boolean }> {
  await requirePlatformAdmin();
  const q = byKey(key); if (!q) return { ok: false };
  if (paused) await q.pause(); else await q.resume();
  return { ok: true };
}
/** Belirli kuyruğun başarısız işlerini yeniden dener. */
export async function retryQueueFailed(key: string): Promise<{ count: number }> {
  await requirePlatformAdmin();
  const q = byKey(key); if (!q) return { count: 0 };
  const jobs = await q.getJobs(["failed"], 0, 499, false);
  let count = 0; for (const j of jobs) { try { await j.retry(); count++; } catch { /* atla */ } }
  return { count };
}
/** İçerik planları (mobese). */
export async function getContentPlans(): Promise<BlogPlanAdminRow[]> {
  await requirePlatformAdmin();
  return listBlogPlansAdmin(200);
}

export type JobState = "waiting" | "active" | "delayed" | "failed" | "completed";

export interface QueueOverview {
  counts: Record<string, number>;
  paused: boolean;
  workerAlive: boolean;
  workerLastBeat: number | null;
}

export interface JobRow {
  id: string; state: JobState; feedId: string; tenantId: string; trigger: string;
  attemptsMade: number; failedReason: string | null;
  timestamp: number | null; processedOn: number | null; finishedOn: number | null;
}

export interface ScheduledRow {
  id: string; tenantId: string; tenantName: string | null; name: string;
  cronExpr: string | null; scheduleStatus: boolean; status: boolean;
  lastRunAt: string | null; nextRunAt: string | null;
}

/** cron-parser v4/v5 uyumlu sonraki çalışma zamanı. */
function nextAfter(expr: string, from: Date): Date | null {
  try {
    const anyCron = cron as unknown as {
      CronExpressionParser?: { parse: (e: string, o: object) => { next: () => { toDate: () => Date } } };
      default?: { parseExpression: (e: string, o: object) => { next: () => { toDate: () => Date } } };
      parseExpression?: (e: string, o: object) => { next: () => { toDate: () => Date } };
    };
    if (anyCron.CronExpressionParser) return anyCron.CronExpressionParser.parse(expr, { currentDate: from }).next().toDate();
    const p = anyCron.default ?? anyCron;
    return p.parseExpression!(expr, { currentDate: from }).next().toDate();
  } catch { return null; }
}

export async function getQueueOverview(): Promise<QueueOverview> {
  await requirePlatformAdmin();
  const counts = await feedQueue.getJobCounts("waiting", "active", "completed", "failed", "delayed", "paused");
  const paused = await feedQueue.isPaused();
  let workerLastBeat: number | null = null;
  try { const v = await connection.get(WORKER_HEARTBEAT_KEY); workerLastBeat = v ? Number(v) : null; } catch { /* redis yok */ }
  const workerAlive = workerLastBeat != null && Date.now() - workerLastBeat < 35_000;
  return { counts: counts as Record<string, number>, paused, workerAlive, workerLastBeat };
}

export async function getJobs(state: JobState, limit = 50): Promise<JobRow[]> {
  await requirePlatformAdmin();
  const jobs = await feedQueue.getJobs([state], 0, limit - 1, false);
  return jobs.filter(Boolean).map((j) => ({
    id: String(j.id),
    state,
    feedId: j.data?.feedId ?? "",
    tenantId: j.data?.tenantId ?? "",
    trigger: j.data?.trigger ?? "",
    attemptsMade: j.attemptsMade ?? 0,
    failedReason: j.failedReason ?? null,
    timestamp: j.timestamp ?? null,
    processedOn: j.processedOn ?? null,
    finishedOn: j.finishedOn ?? null,
  }));
}

export async function retryJob(id: string): Promise<{ ok: boolean }> {
  await requirePlatformAdmin();
  const job = await feedQueue.getJob(id);
  if (job) await job.retry();
  return { ok: true };
}

export async function removeJob(id: string): Promise<{ ok: boolean }> {
  await requirePlatformAdmin();
  const job = await feedQueue.getJob(id);
  if (job) await job.remove();
  return { ok: true };
}

export async function promoteJob(id: string): Promise<{ ok: boolean }> {
  await requirePlatformAdmin();
  const job = await feedQueue.getJob(id);
  if (job) await job.promote();
  return { ok: true };
}

export async function setQueuePaused(paused: boolean): Promise<{ ok: boolean }> {
  await requirePlatformAdmin();
  if (paused) await feedQueue.pause(); else await feedQueue.resume();
  return { ok: true };
}

export async function retryAllFailed(): Promise<{ count: number }> {
  await requirePlatformAdmin();
  const jobs = await feedQueue.getJobs(["failed"], 0, 499, false);
  let count = 0;
  for (const j of jobs) { try { await j.retry(); count++; } catch { /* atla */ } }
  return { count };
}

export async function clearFailed(): Promise<{ count: number }> {
  await requirePlatformAdmin();
  const jobs = await feedQueue.getJobs(["failed"], 0, 999, false);
  let count = 0;
  for (const j of jobs) { try { await j.remove(); count++; } catch { /* atla */ } }
  return { count };
}

export async function getScheduledFeeds(): Promise<ScheduledRow[]> {
  await requirePlatformAdmin();
  const feeds = await listScheduledFeedsAdmin();
  const now = new Date();
  return feeds.map((f) => {
    const from = f.lastRunAt ?? now;
    const next = f.scheduleStatus && f.status && f.cronExpr ? nextAfter(f.cronExpr, from > now ? from : now) : null;
    return {
      id: f.id, tenantId: f.tenantId, tenantName: f.tenantName, name: f.name,
      cronExpr: f.cronExpr, scheduleStatus: f.scheduleStatus, status: f.status,
      lastRunAt: f.lastRunAt ? f.lastRunAt.toISOString() : null,
      nextRunAt: next ? next.toISOString() : null,
    };
  });
}

export async function toggleSchedule(feedId: string, enabled: boolean): Promise<{ ok: boolean }> {
  await requirePlatformAdmin();
  await setFeedScheduleStatus(feedId, enabled);
  return { ok: true };
}

export async function runFeedNow(feedId: string): Promise<{ ok: boolean; error?: string }> {
  await requirePlatformAdmin();
  const tenantId = await getFeedTenant(feedId);
  if (!tenantId) return { ok: false, error: "Feed bulunamadı" };
  await enqueueFeedRun({ tenantId, feedId, trigger: "manual" });
  return { ok: true };
}

// ————— Canlı iş listesi (tüm kuyruklar, müşteri adıyla) —————

export interface LiveJobRow {
  queueKey: string; queueLabel: string;
  id: string; state: JobState;
  tenantId: string | null; tenantName: string | null;
  /** İşin ne olduğu: feed/scrape/blog/görünürlük + payload kimliği. */
  subject: string;
  trigger: string | null;
  /** Kuyruğa eklendiği an (ms) — "kaç dk önce kuyruğa geldi" bundan hesaplanır. */
  enqueuedAt: number | null;
  /** delayed işler için planlanan çalışma anı (ms). */
  runAt: number | null;
  processedOn: number | null;
  attemptsMade: number;
  failedReason: string | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function jobSubject(queueKey: string, data: any): string {
  if (!data) return "—";
  if (queueKey === "feed") return data.feedName ? `Feed: ${data.feedName}` : data.feedId ? `Feed ${String(data.feedId).slice(0, 8)}` : "Feed senkron";
  if (queueKey === "scrape") return data.targetId ? `Hedef ${String(data.targetId).slice(0, 8)}` : "Rakip tarama";
  if (queueKey === "blog") return data.planId ? `Plan ${String(data.planId).slice(0, 8)}` : "Blog üretimi";
  if (queueKey === "visibility") return data.targetId ? `Site ${String(data.targetId).slice(0, 8)}` : "AI görünürlük ölçümü";
  return "—";
}

/** Tüm kuyruklardaki bekleyen/aktif/gecikmeli/başarısız işleri müşteri adıyla listeler. */
export async function getLiveJobs(states: JobState[] = ["active", "waiting", "delayed", "failed"], perState = 50): Promise<LiveJobRow[]> {
  await requirePlatformAdmin();
  const out: LiveJobRow[] = [];
  for (const { key, label, q } of QUEUE_REG) {
    for (const state of states) {
      let jobs: any[] = [];
      try { jobs = await q.getJobs([state], 0, perState - 1, false); } catch { continue; }
      for (const j of jobs) {
        if (!j) continue;
        const ts = j.timestamp ?? null;
        out.push({
          queueKey: key, queueLabel: label,
          id: String(j.id), state,
          tenantId: j.data?.tenantId ?? null, tenantName: null,
          subject: jobSubject(key, j.data),
          trigger: j.data?.trigger ?? null,
          enqueuedAt: ts,
          runAt: state === "delayed" && ts != null ? ts + (j.delay ?? 0) : null,
          processedOn: j.processedOn ?? null,
          attemptsMade: j.attemptsMade ?? 0,
          failedReason: j.failedReason ? String(j.failedReason).slice(0, 300) : null,
        });
      }
    }
  }
  // Müşteri adlarını tek sorguda çöz
  const names = await getTenantNames(out.map((r) => r.tenantId ?? "").filter(Boolean));
  for (const r of out) if (r.tenantId) r.tenantName = names[r.tenantId] ?? null;
  // Aktif → bekleyen → gecikmeli → başarısız; kendi içinde en yeni üstte
  const rank: Record<string, number> = { active: 0, waiting: 1, delayed: 2, failed: 3, completed: 4 };
  out.sort((a, b) => (rank[a.state] - rank[b.state]) || ((b.enqueuedAt ?? 0) - (a.enqueuedAt ?? 0)));
  return out;
}

/** ZORLA İPTAL: "active"/kilitli takılı işleri de kaldırır. Normal remove() kilitli işte hata atar;
 *  bu yüzden (a) feed ise çalışan pipeline'a iptal işareti + uygulama feed kilidini siler,
 *  (b) BullMQ job kilidini siler → sonra işi kaldırır. Takılı işi temizlemenin tek güvenilir yolu. */
export async function forceCancelJob(queueKey: string, id: string): Promise<{ ok: boolean; error?: string }> {
  await requirePlatformAdmin();
  const q = byKey(queueKey);
  if (!q) return { ok: false, error: "Kuyruk yok" };
  const job = await q.getJob(id);
  if (!job) return { ok: false, error: "İş bulunamadı (zaten temizlenmiş olabilir)." };

  // 1) Feed işi: çalışan pipeline'a iptal işareti (parti aralarında durur) + uygulama feed kilidini sil.
  if (queueKey === "feed") {
    const feedId = (job.data as { feedId?: string })?.feedId;
    const tenantId = (job.data as { tenantId?: string })?.tenantId;
    if (tenantId && feedId) { try { await requestCancelLatestRun(tenantId, feedId); } catch { /* akışı bozma */ } }
    if (feedId) { try { await connection.del(`lock:feed:${feedId}`); } catch { /* redis yok */ } }
  }
  // 2) BullMQ job kilidini sil → "active/kilitli" iş de kaldırılabilsin.
  try {
    const prefix = (q.opts as { prefix?: string })?.prefix ?? "bull";
    await connection.del(`${prefix}:${q.name}:${id}:lock`);
  } catch { /* redis yok */ }
  // 3) İşi kaldır.
  try { await job.remove(); return { ok: true }; }
  catch (e) { return { ok: false, error: "İş hâlâ kilitli: " + (e as Error).message + " — birkaç saniye sonra tekrar deneyin." }; }
}

/** Herhangi bir kuyruktan tek işi yeniden dener / siler / öne alır. */
export async function jobAction(queueKey: string, id: string, action: "retry" | "remove" | "promote"): Promise<{ ok: boolean; error?: string }> {
  await requirePlatformAdmin();
  const q = byKey(queueKey); if (!q) return { ok: false, error: "Kuyruk yok" };
  try {
    const job = await q.getJob(id);
    if (!job) return { ok: false, error: "İş bulunamadı" };
    if (action === "retry") await job.retry();
    else if (action === "remove") await job.remove();
    else await job.promote();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
