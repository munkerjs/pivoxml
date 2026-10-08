// Desi Analizi arka plan işi: BullMQ kuyruğu + Redis ilerleme. Worker'dan da import edilir → göreli import.
import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";

export const DESI_QUEUE = "desi-analysis-runs";
export interface DesiJob { tenantId: string; useAi: boolean }
export const desiQueue = new Queue<DesiJob, void, "run">(DESI_QUEUE, { connection: connection as unknown as ConnectionOptions });

export interface DesiProgress {
  state: "queued" | "running" | "done" | "error";
  total: number; processed: number;
  aiItems: number; aiCalls: number; aiFailed: number;
  note: string | null; current: string | null;
  startedAt: number; finishedAt: number | null;
  /** Son yazım zamanı: "running" iken uzun süre güncellenmezse iş kesilmiş sayılır (deploy/çökme). */
  beatAt?: number;
}
const key = (tid: string) => `desi-analysis-progress:${tid}`;
export async function writeDesiProgress(tid: string, p: DesiProgress): Promise<void> {
  try { await connection.set(key(tid), JSON.stringify({ ...p, beatAt: Date.now() }), "PX", 6 * 60 * 60_000); } catch { /* best-effort */ }
}
export async function readDesiProgress(tid: string): Promise<DesiProgress | null> {
  try { const raw = await connection.get(key(tid)); return raw ? (JSON.parse(raw) as DesiProgress) : null; } catch { return null; }
}
/** Tenant başına tek iş: çalışan/bekleyen varsa yenisi eklenmez. */
export async function enqueueDesiAnalysis(tid: string, useAi: boolean): Promise<{ ok: boolean; error?: string }> {
  const jobId = `desi-${tid}`;
  const existing = await desiQueue.getJob(jobId);
  if (existing) {
    const st = await existing.getState();
    if (st === "active" || st === "waiting" || st === "delayed") return { ok: false, error: "Analiz zaten çalışıyor." };
    await existing.remove().catch(() => {});
  }
  await writeDesiProgress(tid, { state: "queued", total: 0, processed: 0, aiItems: 0, aiCalls: 0, aiFailed: 0, note: null, current: null, startedAt: Date.now(), finishedAt: null });
  await desiQueue.add("run", { tenantId: tid, useAi }, { jobId, removeOnComplete: true, removeOnFail: true, attempts: 1 });
  return { ok: true };
}
