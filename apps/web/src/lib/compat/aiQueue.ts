// Uyumlu ürünler yapay zeka işi (worker, kuyruk compat-ai-runs). Hesap başına TEK iş (dedup); canlı ilerleme Redis'te.
// mode "map" = kategori haritası önerisi; "scan" = onaylı haritadaki cihaz kartlarının taraması (değişmeyen atlanır).
// Tekrar-güvenli: her kart bitince kaydedilir, yalnız öneri tablolarına yazar → deploy kesse de yeniden koşmak güvenli.
import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";

export interface CompatAiJob { tenantId: string; mode: "map" | "scan"; trigger: "manual" | "nightly"; force?: boolean; limit?: number }
export const COMPAT_AI_QUEUE = "compat-ai-runs";
export const compatAiQueue = new Queue<CompatAiJob, void, "run">(COMPAT_AI_QUEUE, { connection: connection as unknown as ConnectionOptions });

export interface CompatAiProgress {
  state: "queued" | "running" | "done" | "error";
  mode: CompatAiJob["mode"];
  phase: string;
  done: number; total: number;
  startedAt: number; finishedAt: number | null;
  stats: Record<string, number>;
  error?: string;
}
const progKey = (tid: string) => `compat-ai-progress:${tid}`;
export async function writeCompatAiProgress(tid: string, p: CompatAiProgress): Promise<void> {
  try { await connection.set(progKey(tid), JSON.stringify(p), "PX", 12 * 60 * 60_000); } catch { /* best-effort */ }
}
export async function readCompatAiProgress(tid: string): Promise<CompatAiProgress | null> {
  try { const r = await connection.get(progKey(tid)); return r ? (JSON.parse(r) as CompatAiProgress) : null; } catch { return null; }
}

/** Kuyruğa al. Hesabın işi bekliyor/çalışıyorsa yeni iş eklenmez (busy). */
export async function enqueueCompatAi(job: CompatAiJob): Promise<{ queued: boolean; busy?: boolean }> {
  const jobId = `compat-ai-${job.tenantId}`;
  const existing = await compatAiQueue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state === "active" || state === "waiting" || state === "delayed") {
      let alive = true;
      if (state === "active") { try { alive = (await connection.pttl(`bull:${COMPAT_AI_QUEUE}:${jobId}:lock`)) > 0; } catch { /* canlı say */ } }
      if (alive) return { queued: false, busy: true };
    }
    try { await existing.remove(); } catch { /* kalıntı */ }
  }
  await compatAiQueue.add("run", job, { jobId, removeOnComplete: 20, removeOnFail: 20 });
  await writeCompatAiProgress(job.tenantId, { state: "queued", mode: job.mode, phase: "Sırada", done: 0, total: 0, startedAt: Date.now(), finishedAt: null, stats: {} });
  return { queued: true };
}
