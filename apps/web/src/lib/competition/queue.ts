// Rekabet Analizi işi (worker, kuyruk competition-runs). Hesap başına TEK iş (dedup); canlı ilerleme Redis'te.
// full = tüm havuz; incremental = son turdan beri değişen feed ürünleri (feed turu sonrası tetiklenir).
import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";

export interface CompetitionJob { tenantId: string; mode: "full" | "incremental"; trigger: "manual" | "feed" | "nightly" }
export const COMPETITION_QUEUE = "competition-runs";
export const competitionQueue = new Queue<CompetitionJob, void, "run">(COMPETITION_QUEUE, { connection: connection as unknown as ConnectionOptions });

async function lockAlive(jobId: string): Promise<boolean> {
  try { return (await connection.pttl(`bull:${COMPETITION_QUEUE}:${jobId}:lock`)) > 0; } catch { return true; }
}

/** Çalışan "değişenler" turu sırasında istenen tam tarama: tur bitince worker bunu okuyup tam taramayı başlatır. */
export const pendingFullKey = (tenantId: string) => `competition:pending-full:${tenantId}`;

/** Kuyruğa al. Bekleyen iş varsa ve yeni istek "full" ise bekleyen işi full'e yükseltir. Aktif iş varsa yeni iş eklenmez;
 *  ama aktif iş artımlıysa ve tam tarama istendiyse istek ertelenir (deferred) — tur bitince tam tarama başlar. */
export async function enqueueCompetition(job: CompetitionJob, delayMs = 0): Promise<{ queued: boolean; deferred?: boolean }> {
  const jobId = `competition-${job.tenantId}`;
  const existing = await competitionQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "active") {
      if (await lockAlive(jobId)) {
        if (job.mode === "full" && existing.data.mode !== "full") {
          await connection.set(pendingFullKey(job.tenantId), job.trigger, "EX", 24 * 3600);
          return { queued: false, deferred: true };
        }
        return { queued: false };
      }
      try { await existing.remove(); } catch { /* stalled-checker toparlar */ }
    } else if (state === "waiting" || state === "delayed") {
      if (job.mode === "full" && existing.data.mode !== "full") { try { await existing.updateData({ ...existing.data, mode: "full", trigger: job.trigger }); } catch { /* yok say */ } }
      return { queued: false };
    } else { try { await existing.remove(); } catch { /* kalıntı */ } }
  }
  await competitionQueue.add("run", job, { jobId, delay: delayMs, removeOnComplete: 20, removeOnFail: 20 });
  return { queued: true };
}

export interface CompetitionProgress {
  state: "queued" | "running" | "done" | "error";
  mode: "full" | "incremental";
  phase: string;
  done: number; total: number;
  startedAt: number; finishedAt: number | null;
  stats?: Record<string, number>;
  error?: string;
}
const progKey = (tid: string) => `competition-progress:${tid}`;
export async function writeCompetitionProgress(tid: string, p: CompetitionProgress): Promise<void> {
  try { await connection.set(progKey(tid), JSON.stringify(p), "PX", 6 * 60 * 60_000); } catch { /* best-effort */ }
}
export async function readCompetitionProgress(tid: string): Promise<CompetitionProgress | null> {
  try { const r = await connection.get(progKey(tid)); return r ? (JSON.parse(r) as CompetitionProgress) : null; } catch { return null; }
}
