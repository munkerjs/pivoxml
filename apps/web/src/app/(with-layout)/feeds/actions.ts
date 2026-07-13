"use server";
import * as cron from "cron-parser";
import { listFeedsPage, deleteFeeds as dbDelete, listFeedsForCalendar, CRON_PRESETS, type FeedListRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";

export interface FeedListRowX extends FeedListRow { nextRunAt: string | null }

export async function fetchFeedsPage(q: DataGridQuery): Promise<{ rows: FeedListRowX[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const r = await listFeedsPage(tid, { pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
  const now = new Date();
  const rows: FeedListRowX[] = r.rows.map((f) => {
    let nextRunAt: string | null = null;
    if (f.scheduleStatus && f.status && f.cronExpr && f.cronExpr !== "manual") {
      const base = f.lastRunAt && f.lastRunAt.getTime() > now.getTime() ? f.lastRunAt : now;
      const it = makeCronIter(f.cronExpr, base);
      if (it) { try { nextRunAt = it.next().toISOString(); } catch { /* geçersiz cron */ } }
    }
    return { ...f, nextRunAt };
  });
  return { rows, total: r.total };
}

export async function deleteFeeds(ids: string[]): Promise<void> {
  const tid = await currentTenantId();
  if (!tid) return;
  await dbDelete(tid, ids);
}

export interface ScheduleFeedRow { id: string; name: string; supplierName: string | null; cronExpr: string; cronLabel: string; paused: boolean; occurrences: string[] }
export interface FeedScheduleResult { from: string; to: string; feeds: ScheduleFeedRow[] }

/** cron-parser v4/v5 uyumlu; `from` sonrası tekrar tekrar sonraki zamanı veren iterator. */
function makeCronIter(expr: string, from: Date): { next: () => Date } | null {
  try {
    const anyCron = cron as unknown as {
      CronExpressionParser?: { parse: (e: string, o: object) => { next: () => { toDate: () => Date } } };
      default?: { parseExpression: (e: string, o: object) => { next: () => { toDate: () => Date } } };
      parseExpression?: (e: string, o: object) => { next: () => { toDate: () => Date } };
    };
    if (anyCron.CronExpressionParser) { const it = anyCron.CronExpressionParser.parse(expr, { currentDate: from }); return { next: () => it.next().toDate() }; }
    const p = anyCron.default ?? anyCron;
    const it = p.parseExpression!(expr, { currentDate: from });
    return { next: () => it.next().toDate() };
  } catch { return null; }
}

/** Önümüzdeki `days` gün için cron tanımlı feed'lerin tetiklenme zamanları (çalışma takvimi). */
export async function getFeedSchedule(days = 7): Promise<FeedScheduleResult> {
  const tid = await currentTenantId();
  const now = new Date();
  const end = new Date(now.getTime() + days * 86400000);
  if (!tid) return { from: now.toISOString(), to: end.toISOString(), feeds: [] };

  const feeds = await listFeedsForCalendar(tid);
  const rows: ScheduleFeedRow[] = feeds.map((f) => {
    const paused = !f.scheduleStatus;
    const occurrences: string[] = [];
    if (!paused) {
      const it = makeCronIter(f.cronExpr, now);
      if (it) {
        for (let i = 0; i < 5000; i++) {
          const d = it.next();
          if (d.getTime() > end.getTime()) break;
          occurrences.push(d.toISOString());
        }
      }
    }
    const cronLabel = CRON_PRESETS.find((p) => p.key === f.cronExpr)?.label ?? f.cronExpr;
    return { id: f.id, name: f.name, supplierName: f.supplierName, cronExpr: f.cronExpr, cronLabel, paused, occurrences };
  });
  return { from: now.toISOString(), to: end.toISOString(), feeds: rows };
}
