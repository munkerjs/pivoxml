// Görsel Stüdyosu toplu işi: seçili ürünlerin görsellerini arka planda standartlaştırır (worker, kuyruk image-studio-runs).
// Hesap başına TEK iş (dedup); canlı ilerleme + iptal Redis'te (1 saat TTL).
import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";
import type { StudioSettings } from "./process";

export interface ImageStudioJob {
  tenantId: string;
  mscIds: string[];
  settings: StudioSettings;
  /** main = yalnız ana (ilk) görsel · all = tüm görseller */
  scope: "main" | "all";
}
export const IMAGE_STUDIO_QUEUE = "image-studio-runs";
export const imageStudioQueue = new Queue<ImageStudioJob, void, "run">(IMAGE_STUDIO_QUEUE, { connection: connection as unknown as ConnectionOptions });

async function lockAlive(jobId: string): Promise<boolean> {
  try { return (await connection.pttl(`bull:${IMAGE_STUDIO_QUEUE}:${jobId}:lock`)) > 0; } catch { return true; }
}

export async function enqueueImageStudio(job: ImageStudioJob): Promise<{ queued: boolean }> {
  const jobId = `image-studio-${job.tenantId}`;
  const existing = await imageStudioQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "active") {
      if (await lockAlive(jobId)) return { queued: false };
      try { await existing.remove(); } catch { /* stalled-checker toparlar */ }
    } else if (state === "waiting" || state === "delayed") return { queued: false };
    else { try { await existing.remove(); } catch { /* kalıntı */ } }
  }
  await imageStudioQueue.add("run", job, { jobId, removeOnComplete: 20, removeOnFail: 20 });
  return { queued: true };
}

export interface ImageStudioProgress {
  state: "queued" | "running" | "done" | "error" | "canceled";
  total: number; processed: number;
  /** standartlaştırılan görsel sayısı */
  images: number;
  /** atlanan görsel (zemin beyaz değil, okunamadı…) */
  skipped: number;
  failed: number;
  bytesIn: number; bytesOut: number;
  startedAt: number; finishedAt: number | null;
  issues: { id: string; name: string; reason: string }[];
  error?: string;
}
const progKey = (tid: string) => `image-studio-progress:${tid}`;
const cancelKey = (tid: string) => `image-studio-cancel:${tid}`;
const TTL = 60 * 60_000;

export async function writeImageStudioProgress(tid: string, p: ImageStudioProgress): Promise<void> {
  try { await connection.set(progKey(tid), JSON.stringify({ ...p, issues: p.issues.slice(0, 80) }), "PX", TTL); } catch { /* best-effort */ }
}
export async function readImageStudioProgress(tid: string): Promise<ImageStudioProgress | null> {
  try { const r = await connection.get(progKey(tid)); return r ? (JSON.parse(r) as ImageStudioProgress) : null; } catch { return null; }
}
export async function setImageStudioCancel(tid: string): Promise<void> {
  try { await connection.set(cancelKey(tid), "1", "PX", 2 * TTL); } catch { /* best-effort */ }
}
export async function isImageStudioCanceled(tid: string): Promise<boolean> {
  try { return (await connection.get(cancelKey(tid))) === "1"; } catch { return false; }
}
export async function clearImageStudioCancel(tid: string): Promise<void> {
  try { await connection.del(cancelKey(tid)); } catch { /* best-effort */ }
}
