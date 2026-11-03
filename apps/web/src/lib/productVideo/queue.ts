// Ürün videosu render kuyruğu (worker, `video-runs`). Aynı anda TEK render (CPU yoğun). İş kimliği DB işinden türetilir →
// aynı iş iki kez kuyruğa girmez. Deploy worker'ı yeniden başlatır: kuyruk denetim listesinde (CLAUDE.md).
import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";

export interface ProductVideoRunJob { tenantId: string; jobId: string }
export const PRODUCT_VIDEO_QUEUE = "video-runs";
export const productVideoQueue = new Queue<ProductVideoRunJob, void, "render">(PRODUCT_VIDEO_QUEUE, { connection: connection as unknown as ConnectionOptions });

export async function enqueueProductVideo(job: ProductVideoRunJob): Promise<void> {
  const id = `video-${job.jobId}`;
  const existing = await productVideoQueue.getJob(id);
  if (existing) {
    const state = await existing.getState();
    if (state === "active" || state === "waiting" || state === "delayed") return;
    try { await existing.remove(); } catch { /* kalıntı */ }
  }
  await productVideoQueue.add("render", job, { jobId: id, removeOnComplete: 50, removeOnFail: 50 });
}
