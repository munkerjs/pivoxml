"use client";
// Yazı düzenleyicisi > Video: yazıya bağlı AI ürün videosu (options.video.jobId; sahip = yazının ana ürünü) + YouTube senaryosu (data.youtube).
// Video hazır olunca sitede yayındaki/taslaktaki yazı otomatik yeniden gönderilir (worker); burada durum, önizleme, senaryoyu düzenleyip
// yeniden üretme (aynı stüdyo), ürün sayfasında da yayınlama ("Sitede yayınla") ve yazıdan ayırma.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clapperboard, Loader2, Sparkles, Unlink, RefreshCw } from "lucide-react";
import type { AffiliateOwnVideo, MscVideo, ProductVideoJobRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { YoutubeContent } from "@/lib/affiliate/content";
import { confirmDialog } from "@/lib/confirm";
import { ProductVideoStudio, ProductVideoJobs } from "../../../../msc/[id]/ProductVideoStudio";
import { getVideoJobAction } from "../../../../msc/[id]/videoActions";
import { startArticleVideoAction, detachArticleVideoAction, generateArticleYoutubeAction, getVideoEnvAction } from "../../../actions";
import { VideoOptionsFields, DEFAULT_VIDEO_CHOICE, videoRequest, videoBlocker, type VideoChoice, type VideoEnv } from "../../VideoOptionsFields";
import { YoutubeView, actionFailMsg } from "../../product/[id]/ContentEditor";
import { VIDEO_STATUS } from "../../ProductContentSummary";

export function ArticleVideoPanel({ articleId, lang, mainProductId, images, ownVideos, initialJob, youtube, hasLiveSite }: {
  articleId: string; lang: string; mainProductId: string | null; images: string[]; ownVideos: AffiliateOwnVideo[];
  initialJob: ProductVideoJobRow | null; youtube: YoutubeContent | null; hasLiveSite: boolean;
}) {
  const router = useRouter();
  const [job, setJob] = React.useState<ProductVideoJobRow | null>(initialJob);
  const [studio, setStudio] = React.useState(false);
  const [busy, setBusy] = React.useState<null | "video" | "yt" | "detach">(null);
  const [env, setEnv] = React.useState<VideoEnv | null>(null);
  const [choice, setChoice] = React.useState<VideoChoice>({ ...DEFAULT_VIDEO_CHOICE, ai: true });
  const [videos, setVideos] = React.useState<AffiliateOwnVideo[]>(ownVideos);
  React.useEffect(() => setJob(initialJob), [initialJob]);
  React.useEffect(() => { if (!job) getVideoEnvAction().then((r) => { if (r.ok && r.data) setEnv(r.data); }).catch(() => {}); }, [job]);
  // Üretim sürerken 5 sn'de bir durum; bitince sayfa tazelenir (sitedeki yazı worker'da güncellenir).
  const live = job && (job.status === "queued" || job.status === "rendering");
  React.useEffect(() => {
    if (!live || !job) return;
    const t = setInterval(async () => {
      const j = await getVideoJobAction(job.id).catch(() => null);
      if (j) { setJob(j); if (j.status !== "queued" && j.status !== "rendering") router.refresh(); }
    }, 5000);
    return () => clearInterval(t);
  }, [live, job, router]);
  const publishedUrls = videos.flatMap((v) => (v.kind === "file" ? [v.url] : []));
  const owner = React.useMemo(() => ({ kind: "affiliate" as const, id: mainProductId ?? "" }), [mainProductId]);
  const blocker = videoBlocker(env, lang);

  const startVideo = async () => {
    setBusy("video");
    try {
      const r = await startArticleVideoAction(articleId, videoRequest(choice));
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Video senaryosu yazıldı ve üretim kuyruğa alındı. Hazır olunca yazının altına eklenir.");
      const j = r.data?.jobId ? await getVideoJobAction(r.data.jobId) : null;
      if (j) setJob(j);
      router.refresh();
    } catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };
  const detach = async () => {
    if (!(await confirmDialog({ text: "Video bu yazıdan ayrılsın mı? Video dosyası ve üretim kaydı silinmez. Sitedeki yazıdan kalkması için yazıyı yeniden gönderin.", confirmText: "Ayır" }))) return;
    setBusy("detach");
    try { const r = await detachArticleVideoAction(articleId); if (!r.ok) toast.error(r.error); else { setJob(null); router.refresh(); } }
    catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };
  const genYoutube = async () => {
    setBusy("yt");
    try {
      const r = await generateArticleYoutubeAction(articleId, choice.ytLength);
      if (!r.ok) toast.error(r.error);
      else if (!r.data?.ok) toast.error(r.data?.error ?? "Üretilemedi");
      else { toast.success("YouTube senaryosu eklendi."); router.refresh(); }
    } catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };

  const st = job ? VIDEO_STATUS[job.status] : null;
  return (
    <Card id="video">
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Clapperboard className="size-4" /> Video</h3>
          <span className="text-xs text-muted-foreground">Yazının en altına gömülen AI video ve YouTube senaryosu</span>
        </div>

        {job ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {st && <span className={`rounded px-1.5 py-0.5 text-[11px] ${st.cls}`}>{st.label}</span>}
              <span className="min-w-0 flex-1 truncate">{job.script.title || "AI video"}</span>
              {live && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {job.progress?.stage ?? "sırada"}…</span>}
              <Button size="sm" variant="outline" disabled={!mainProductId || live === true} onClick={() => setStudio(true)}><RefreshCw className="size-4" /> Senaryoyu düzenle / yeniden üret</Button>
              <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={!!busy} onClick={detach}><Unlink className="size-4" /> Yazıdan ayır</Button>
            </div>
            {job.status === "failed" && job.error && <p className="text-xs text-destructive">{job.error}</p>}
            {job.status === "done" && job.output && (
              <video controls preload="none" src={job.output.url} poster={job.output.poster ?? undefined} className="aspect-video w-full max-w-xl rounded-md border bg-black" />
            )}
            <p className="text-xs text-muted-foreground">
              {job.status === "done"
                ? (hasLiveSite ? "Video yazının en altında. Sitede güncellenmediyse “Gönder” ile yazıyı yeniden gönderin." : "Video hazır; yazı bir siteye gönderildiğinde en altta yer alır.")
                : live ? "Üretim sürüyor. Bittiğinde yazı sitede yayında/taslaktaysa otomatik güncellenir." : "Video hazır değil; senaryoyu düzenleyip yeniden üretebilirsiniz."}
            </p>
            {job.status === "done" && (
              <ProductVideoJobs jobs={[job]} publishedUrls={publishedUrls} affiliate onOpen={() => setStudio(true)} onDeleted={() => { setJob(null); router.refresh(); }}
                onPublished={(server: MscVideo[]) => { setVideos(server as AffiliateOwnVideo[]); router.refresh(); }} />
            )}
            {mainProductId && (
              <ProductVideoStudio owner={owner} images={images} open={studio} initialJob={job} publishedUrls={publishedUrls}
                onClose={() => { setStudio(false); getVideoJobAction(job.id).then((j) => j && setJob(j)).catch(() => {}); }}
                onPublished={(server) => { setVideos(server as AffiliateOwnVideo[]); router.refresh(); }}
                onChanged={() => { getVideoJobAction(job.id).then((j) => j && setJob(j)).catch(() => {}); }} />
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <VideoOptionsFields env={env} lang={lang} value={choice} onChange={setChoice} hideYoutube />
            <Button size="sm" disabled={!!busy || !choice.ai || !!blocker || !mainProductId} onClick={startVideo}>
              {busy === "video" ? <Loader2 className="size-4 animate-spin" /> : <Clapperboard className="size-4" />} AI video oluştur ve yazıya ekle
            </Button>
          </div>
        )}

        <div className="space-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold">YouTube senaryosu</h4>
            <span className="text-xs text-muted-foreground">Panelde kalır; siteye gönderilmez.</span>
            <Button size="sm" variant="outline" className="ml-auto" disabled={!!busy} onClick={genYoutube}>
              {busy === "yt" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {youtube ? "Yeniden üret" : "Senaryo üret"}
            </Button>
          </div>
          {youtube ? <YoutubeView data={youtube} /> : <p className="text-xs text-muted-foreground">Bu yazı için YouTube senaryosu yok. “Senaryo üret” yazının içeriğinden başlık, açıklama, etiketler ve seslendirme metni yazar (1 AI isteği).</p>}
        </div>
      </CardContent>
    </Card>
  );
}
