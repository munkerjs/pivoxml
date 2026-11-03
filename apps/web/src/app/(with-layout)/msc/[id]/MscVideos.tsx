"use client";
// Fotoğraf & Video sekmesinin video bölümü: YouTube bağlantısı ya da MP4/WebM dosyası (≤500 MB, parça parça yüklenir).
// Kart kaydedilince yayındaki sitelere `_pm_videos` meta'sı gider → Pivomart ürün görselinde "Videoyu İzle" butonu.
// Kartın <form>'u İÇİNDE: her düğme type="button", metin kutusunda Enter formu göndermez.
import React from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Clapperboard, Film, Link2, Loader2, Play, UploadCloud, X } from "lucide-react";
import type { MscVideo, ProductVideoJobRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatBytes, parseYouTube, youTubeThumb, VIDEO_CHUNK_BYTES, VIDEO_MAX, VIDEO_MAX_BYTES } from "@/lib/msc/videos";
import { ProductVideoStudio, ProductVideoJobs } from "./ProductVideoStudio";
import { getVideoStudioInfo } from "./videoActions";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Dosyayı sırayla parça parça yükler; ağ hatasında parça 3 kez yeniden denenir (sunucu aynı parçayı iki kez eklemez). */
async function uploadVideo(file: File, onProgress: (p: number) => void, signal: AbortSignal): Promise<MscVideo> {
  const uploadId = crypto.randomUUID().replace(/-/g, "");
  const total = Math.ceil(file.size / VIDEO_CHUNK_BYTES);
  for (let i = 0; i < total; i++) {
    const blob = file.slice(i * VIDEO_CHUNK_BYTES, Math.min(file.size, (i + 1) * VIDEO_CHUNK_BYTES));
    const qs = new URLSearchParams({ uploadId, index: String(i), total: String(total), size: String(file.size), name: file.name });
    for (let attempt = 0; ; attempt++) {
      let res: Response | null = null;
      try {
        res = await fetch(`/api/msc/videos/upload?${qs}`, { method: "POST", body: blob, signal, headers: { "Content-Type": "application/octet-stream" } });
      } catch (e) {
        if (signal.aborted || attempt >= 3) throw e;
        await sleep(1500 * (attempt + 1));
        continue;
      }
      const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; video?: MscVideo } | null;
      if (res.ok && j?.ok) {
        if (i === total - 1) {
          if (!j.video) throw new Error("Sunucu video bilgisini döndürmedi.");
          return j.video;
        }
        break;
      }
      if (res.status >= 500 && attempt < 3) { await sleep(1500 * (attempt + 1)); continue; }
      throw new Error(j?.error ?? `Yükleme başarısız (HTTP ${res.status}).`);
    }
    onProgress((i + 1) / total);
  }
  throw new Error("Boş dosya.");
}

export function MscVideos({ mscId, images, videos, onChange }: { mscId: string; images: string[]; videos: MscVideo[]; onChange: (v: MscVideo[]) => void }) {
  // AI video üretimleri (ProductVideoStudio): pencere + geçmiş üretimler.
  const [studio, setStudio] = React.useState<{ job: ProductVideoJobRow | null } | null>(null);
  const [jobs, setJobs] = React.useState<ProductVideoJobRow[]>([]);
  const loadJobs = React.useCallback(() => { getVideoStudioInfo(mscId).then((r) => { if (!("error" in r)) setJobs(r.jobs); }); }, [mscId]);
  React.useEffect(() => { loadJobs(); }, [loadJobs]);
  const addGenerated = (v: MscVideo): boolean => {
    if (latestRef.current.some((x) => x.kind === "file" && v.kind === "file" && x.url === v.url)) { toast.info("Bu video zaten ürüne ekli."); return false; }
    if (latestRef.current.length >= VIDEO_MAX) { toast.error(`En fazla ${VIDEO_MAX} video eklenebilir.`); return false; }
    onChange([...latestRef.current, v]);
    return true;
  };
  const publishedUrls = videos.flatMap((v) => (v.kind === "file" ? [v.url] : []));
  const latestRef = React.useRef(videos);
  latestRef.current = videos;
  const [yt, setYt] = React.useState("");
  const [upload, setUpload] = React.useState<{ name: string; pct: number } | null>(null);
  const [play, setPlay] = React.useState<MscVideo | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  // Yükleme sürerken kaydedilen liste eskisin diye en güncel listeye ekle.
  const latest = React.useRef(videos);
  latest.current = videos;
  React.useEffect(() => () => abortRef.current?.abort(), []);

  const full = videos.length >= VIDEO_MAX;

  const addYouTube = () => {
    const id = parseYouTube(yt);
    if (!id) { toast.error("Geçerli bir YouTube bağlantısı girin (watch, youtu.be ya da Shorts)."); return; }
    if (videos.some((v) => v.kind === "youtube" && v.id === id)) { toast.error("Bu video zaten ekli."); return; }
    if (full) { toast.error(`En fazla ${VIDEO_MAX} video eklenebilir.`); return; }
    onChange([...videos, { kind: "youtube", id }]);
    setYt("");
  };

  const addFile = async (file: File | undefined) => {
    if (!file || upload) return;
    if (!/^video\/(mp4|webm)$/.test(file.type) && !/\.(mp4|webm)$/i.test(file.name)) { toast.error("Yalnız MP4 ya da WebM video yüklenebilir."); return; }
    if (file.size > VIDEO_MAX_BYTES) { toast.error("Video en fazla 500 MB olabilir."); return; }
    if (full) { toast.error(`En fazla ${VIDEO_MAX} video eklenebilir.`); return; }
    const ac = new AbortController();
    abortRef.current = ac;
    setUpload({ name: file.name, pct: 0 });
    try {
      const v = await uploadVideo(file, (p) => setUpload({ name: file.name, pct: p }), ac.signal);
      onChange([...latest.current, v]);
      toast.success("Video yüklendi. Sitelere göndermek için ürünü kaydedin.");
    } catch (e) {
      if (!ac.signal.aborted) toast.error((e as Error).message || "Video yüklenemedi.");
    } finally {
      abortRef.current = null;
      setUpload(null);
    }
  };

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= videos.length) return;
    const next = [...videos];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const setTitle = (i: number, title: string) => onChange(videos.map((v, k) => (k === i ? { ...v, title: title || undefined } : v)));

  return (
    <section className="mt-8 space-y-4 border-t pt-6" aria-labelledby="msc-videos-h">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="msc-videos-h" className="flex items-center gap-2 text-sm font-semibold"><Film className="size-4" /> Videolar</h3>
          <Button type="button" size="sm" onClick={() => setStudio({ job: null })}><Clapperboard className="size-4" /> AI ile video oluştur</Button>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Pivomart temalı sitelerde ürün fotoğrafının köşesinde &quot;Videoyu İzle&quot; butonu çıkar. Birden çok video varsa ürün açıklamasının altında
          &quot;Ürün videoları&quot; galerisi de görünür (Pivomart 0.2.29+). Listedeki sıra sitedeki sıradır.
          Değişiklikler ürünü kaydedince yayındaki sitelere gider. Yüklenen dosya sitenin medya kütüphanesine arka planda indirilir; büyük dosyada birkaç dakika sürebilir.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2 rounded-lg border p-4">
          <p className="flex items-center gap-2 text-sm font-medium"><Link2 className="size-4" /> YouTube bağlantısı</p>
          <div className="flex gap-2">
            <Input value={yt} onChange={(e) => setYt(e.target.value)} placeholder="https://www.youtube.com/watch?v=… ya da youtu.be/…"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addYouTube(); } }} disabled={full} aria-label="YouTube bağlantısı" />
            <Button type="button" variant="outline" onClick={addYouTube} disabled={full || !yt.trim()}>Ekle</Button>
          </div>
          <p className="text-xs text-muted-foreground">Uzun ve kısa bağlantılar, Shorts bağlantıları kabul edilir. Sitede çerezsiz YouTube oynatıcısıyla oynar.</p>
        </div>

        <div
          role="button" tabIndex={0} aria-label="Video dosyası yükle"
          onClick={() => !upload && !full && inputRef.current?.click()}
          onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !upload && !full) { e.preventDefault(); inputRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); addFile(e.dataTransfer.files?.[0]); }}
          className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-4 text-center transition ${upload || full ? "cursor-default opacity-90" : "cursor-pointer hover:bg-muted/40"} ${dragOver ? "border-primary bg-primary/5" : "border-input"}`}
        >
          {upload ? (
            <div className="w-full max-w-sm space-y-2">
              <p className="flex items-center justify-center gap-2 text-sm font-medium"><Loader2 className="size-4 animate-spin text-primary" /> Yükleniyor: {Math.round(upload.pct * 100)}%</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(upload.pct * 100)}>
                <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.max(2, upload.pct * 100)}%` }} />
              </div>
              <p className="truncate text-xs text-muted-foreground">{upload.name}</p>
              <Button type="button" size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); abortRef.current?.abort(); }}>İptal</Button>
            </div>
          ) : (
            <>
              <UploadCloud className="size-7 text-muted-foreground" />
              <p className="text-sm font-medium">{full ? `En fazla ${VIDEO_MAX} video` : "Video dosyasını sürükleyin veya tıklayıp seçin"}</p>
              <p className="text-xs text-muted-foreground">MP4 ya da WebM · en fazla 500 MB</p>
            </>
          )}
          <input ref={inputRef} type="file" accept="video/mp4,video/webm,.mp4,.webm" className="hidden" onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div>

      {videos.length > 0 ? (
        <ul className="space-y-2">
          {videos.map((v, i) => (
            <li key={v.kind === "youtube" ? `yt-${v.id}` : v.url} className="flex flex-wrap items-center gap-3 rounded-lg border p-2">
              <button type="button" onClick={() => setPlay(v)} aria-label="Videoyu oynat"
                className="relative grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-md bg-black">
                {v.kind === "youtube"
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={youTubeThumb(v.id)} alt="" className="size-full object-cover opacity-90" />
                  : <video src={`${v.url}#t=0.5`} preload="metadata" muted className="size-full object-cover" />}
                <span className="absolute grid size-8 place-items-center rounded-full bg-white/90 text-black shadow"><Play className="ml-0.5 size-4 fill-current" /></span>
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-xs text-muted-foreground">
                  {i === 0 && <span className="mr-1.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">İlk oynar</span>}
                  {v.kind === "youtube" ? <>YouTube · {v.id}</> : <>Dosya · {v.name}{v.size ? ` · ${formatBytes(v.size)}` : ""}</>}
                </p>
                <Input value={v.title ?? ""} onChange={(e) => setTitle(i, e.target.value)} placeholder="Başlık (isteğe bağlı, izleme penceresinde görünür)"
                  maxLength={120} className="h-8 text-sm" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} aria-label="Video başlığı" />
              </div>
              <div className="flex items-center gap-1">
                <Button type="button" size="icon" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Yukarı al"><ArrowUp className="size-4" /></Button>
                <Button type="button" size="icon" variant="ghost" onClick={() => move(i, 1)} disabled={i === videos.length - 1} aria-label="Aşağı al"><ArrowDown className="size-4" /></Button>
                <Button type="button" size="icon" variant="ghost" onClick={() => onChange(videos.filter((_, k) => k !== i))} aria-label="Videoyu kaldır"><X className="size-4 text-destructive" /></Button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">Henüz video yok.</p>}

      <ProductVideoJobs jobs={jobs} publishedUrls={publishedUrls} onOpen={(job) => setStudio({ job })} onDeleted={loadJobs}
        onToggle={(v, on) => {
          if (on) { if (addGenerated(v)) toast.success("Video yayına eklendi. Sitelere göndermek için ürünü kaydedin."); }
          else if (v.kind === "file") { onChange(latestRef.current.filter((x) => !(x.kind === "file" && x.url === v.url))); toast.success("Video yayından çıkarıldı. Sitelerden kalkması için ürünü kaydedin."); }
        }} />
      <ProductVideoStudio mscId={mscId} images={images} open={!!studio} initialJob={studio?.job ?? null} publishedUrls={publishedUrls} onClose={() => { setStudio(null); loadJobs(); }} onAdd={addGenerated} onChanged={loadJobs} />

      {play && (
        <div role="dialog" aria-modal="true" aria-label="Video önizleme" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"
          onClick={() => setPlay(null)} onKeyDown={(e) => { if (e.key === "Escape") setPlay(null); }}>
          <div className="relative w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <button type="button" autoFocus onClick={() => setPlay(null)} aria-label="Kapat" className="absolute -top-10 right-0 rounded-full bg-white/90 p-1.5 text-black"><X className="size-5" /></button>
            <div className="aspect-video overflow-hidden rounded-lg bg-black">
              {play.kind === "youtube"
                ? <iframe src={`https://www.youtube-nocookie.com/embed/${play.id}?autoplay=1&rel=0`} title={play.title ?? "YouTube videosu"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="size-full" />
                : <video src={play.url} controls autoPlay playsInline className="size-full" />}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
