// Blog yazısına bağlı AI ürün videosu — WORKER-GÜVENLİ (relative import; `@/` yok).
// Yazının options.video.jobId'si bir affiliate ürün video işini (product_video_jobs, sahip = yazının ana ürünü) gösterir. Video hazır
// olunca yazının WordPress gövdesinin EN ALTINA "Video" bölümü olarak gömülür (<video controls preload="none">). Dosya eklentinin
// /videos/sideload ucuyla sitenin medya kütüphanesine iner (eklenti ≥0.70.0; arka planda) — hazır değilse ya da eklenti eskiyse
// uygulamanın herkese açık https adresi kullanılır (sonraki gönderimde sitedeki adrese geçer).
// Render bitince (run.ts → onProductVideoDone) yazı sitede zaten yayındaysa/taslaksa yeniden gönderilir: aynı yazı GÜNCELLENİR
// (wp_post_id), yeni yazı açılmaz → tekrar-güvenli.
import {
  getProductVideoJob, findAffiliateArticlesByVideoJob, listAffiliateArticlePublications, getAffiliateArticle,
  type ChannelCredentials, type AffiliateOwnVideo,
} from "@velocity/db";
import { resolveAffiliateOwnVideos } from "./videoPush";
import { appBase } from "./publish";

export interface ArticleVideoRef { jobId?: string; productId?: string; youtube?: boolean }

/** options.video (bozuk/eksikse null). */
export function articleVideoRef(options: unknown): ArticleVideoRef | null {
  const v = (options && typeof options === "object" ? (options as Record<string, unknown>).video : null) as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return {
    ...(typeof v.jobId === "string" && uuid.test(v.jobId) ? { jobId: v.jobId } : {}),
    ...(typeof v.productId === "string" && uuid.test(v.productId) ? { productId: v.productId } : {}),
    ...(v.youtube === true ? { youtube: true } : {}),
  };
}

/**
 * Yazının sitedeki video kaydı: iş hazırsa dosyayı siteye indirtir (ya da uygulama adresi). Hazır değilse null.
 * `warnings`: eklenti desteklemiyor / https adresi yok gibi durumlar.
 */
export async function articleVideoForSite(tenantId: string, cred: ChannelCredentials, options: unknown): Promise<{ video: { url: string; poster: string | null; title?: string } | null; warnings: string[] }> {
  const ref = articleVideoRef(options);
  if (!ref?.jobId) return { video: null, warnings: [] };
  const job = await getProductVideoJob(tenantId, ref.jobId);
  if (!job || job.status !== "done" || !job.output) return { video: null, warnings: [] };
  const out = job.output;
  const title = job.script.title?.trim() || undefined;
  const own: AffiliateOwnVideo = { kind: "file", url: out.url, name: `${(title || "video").slice(0, 80)}.mp4`, size: out.sizeBytes, mime: out.mime || "video/mp4", poster: out.poster ?? null, jobId: job.id, ...(title ? { title } : {}) };
  const r = await resolveAffiliateOwnVideos(cred, [own], appBase());
  const v = r.videos[0];
  return { video: v ? { url: v.url, poster: v.thumb ?? null, ...(title ? { title } : {}) } : null, warnings: r.warnings };
}

/**
 * Video işi bitti (worker): bu işe bağlı yazılar sitede yayında/taslaksa yeniden gönderilir (video en alta eklenir).
 * Hata yayını bozmaz; sonuç sayıları döner. `publish` bağımlılığı çağıran tarafta verilir (döngüsel import olmasın).
 */
export async function onProductVideoDone(
  tenantId: string, jobId: string,
  publish: (tenantId: string, articleId: string, channelId: string, opts: { status: "draft" | "publish"; publishMissing: boolean; disclosure: boolean }) => Promise<{ ok: boolean; error?: string }>,
): Promise<{ updated: number; failed: string[] }> {
  const ids = await findAffiliateArticlesByVideoJob(tenantId, jobId);
  let updated = 0; const failed: string[] = [];
  for (const id of ids) {
    const a = await getAffiliateArticle(tenantId, id);
    if (!a) continue;
    const disclosure = (a.options as Record<string, unknown>)?.disclosure !== false;
    const pubs = (await listAffiliateArticlePublications(tenantId, id)).filter((p) => p.wpPostId && (p.status === "published" || p.status === "draft"));
    for (const p of pubs) {
      const r = await publish(tenantId, id, p.channelId, { status: p.status === "published" ? "publish" : "draft", publishMissing: false, disclosure })
        .catch((e) => ({ ok: false, error: (e as Error).message }));
      if (r.ok) updated++; else failed.push(`${p.channelName}: ${r.error ?? "hata"}`);
    }
  }
  return { updated, failed };
}
