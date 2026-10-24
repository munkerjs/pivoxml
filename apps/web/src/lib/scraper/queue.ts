import { Queue, type ConnectionOptions } from "bullmq";
import { connection } from "../feeds/queue";

/** kind: "scrape" (varsayılan, fiyat çekimi) | "discover" (sitemap/robots/llms → eşleştirme önerileri) | "watch" (sitemap lastmod izleme)
 *  | "verify" (önerilerin rakip sayfasını sırayla doğrulama; hedef başına tekil). */
export interface ScrapeJob { tenantId: string; targetId: string; trigger: "manual" | "scheduled"; kind?: "scrape" | "discover" | "watch" | "verify" }
export const SCRAPE_QUEUE = "scrape-runs";
export const scrapeQueue = new Queue<ScrapeJob, void, "run">(SCRAPE_QUEUE, { connection: connection as unknown as ConnectionOptions });

export async function enqueueScrape(job: ScrapeJob): Promise<{ queued: boolean }> {
  // Doğrulama işi hedef başına tekil: zaten sıradaysa/çalışıyorsa yenisi eklenmez (biten iş silinir → id serbest kalır).
  if (job.kind === "verify") {
    const jobId = `verify-${job.targetId}`;
    const existing = await scrapeQueue.getJob(jobId);
    if (existing && ["waiting", "active", "delayed"].includes(await existing.getState())) return { queued: false };
    if (existing) await existing.remove().catch(() => {});
    await scrapeQueue.add("run", job, { jobId, removeOnComplete: true, removeOnFail: true });
    return { queued: true };
  }
  await scrapeQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
  return { queued: true };
}
