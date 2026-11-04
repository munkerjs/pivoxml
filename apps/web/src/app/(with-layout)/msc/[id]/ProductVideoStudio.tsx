"use client";
// AI ürün videosu penceresi: Ayarlar → Senaryo (AI yazar, kullanıcı düzenler) → Üretim (worker, canlı ilerleme) → önizleme +
// "Ürüne ekle". Kartın formu içinde açılır; her düğme type="button". Değerler sunucudan (videoActions), istemci yalnız
// `@/lib/productVideo/plan` saf modülünü ve `@velocity/db`'den TİP alır.
// Sahip (`owner`): MSC kartı ya da affiliate ürün (Affiliate > Ürünler > ürün detayı). Affiliate'te yardımcı ürün / kendi video
// kesiti yok, varsayılan dil ürünün içerik dili, platform görsellerinin kullanımı için uyarı gösterilir.
import React from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check as CheckIcon, Clapperboard, Loader2, Plus, RotateCcw, Settings2, Sparkles, Trash2, TriangleAlert, Wand2, X } from "lucide-react";
import type { MscVideo, ProductVideoJobRow, ProductVideoOptions, ProductVideoScript, VideoLook, VideoScene, VideoVisual } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { formatBytes } from "@/lib/msc/videos";
import { AI_CLIP_MODELS, LENGTHS, SPEECH_RATES, VIDEO_LANGS, VOICES, defaultVideoOptions, estimateVideo, normalizeLook, templateById, templatesFor, voiceFits, type VideoTemplate } from "@/lib/productVideo/plan";
import { MscPickerModal } from "../MscPickerModal";
import {
  getVideoStudioInfo, getElevenVoicesAction, draftVideoScriptAction, saveVideoScriptAction, renderVideoAction, getVideoJobAction,
  cancelVideoAction, deleteVideoJobAction, setVideoJobPublishedAction, type VideoStudioInfo,
} from "./videoActions";

type Step = "settings" | "script" | "render";
const STAGE: Record<string, string> = { queued: "Sırada bekliyor", voice: "Seslendirme", visuals: "Sahne görüntüleri", render: "Sahneler kodlanıyor", compose: "Kurgu, ses ve altyazı" };
const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const usd = (n: number) => `${n < 0.01 && n > 0 ? "<0,01" : n.toFixed(2).replace(".", ",")} $`;
const visualLabel: Record<VideoVisual["kind"], string> = { product: "Ürün fotoğrafı", stock: "Stok video", ai_image: "AI görsel", ai_clip: "AI kullanım klibi", companion: "Yardımcı ürün fotoğrafı", own_clip: "Ürünün kendi videosu" };

export type VideoStudioOwner = { kind: "msc" | "affiliate"; id: string };

export function ProductVideoStudio({ owner, images, open, initialJob, publishedUrls, onClose, onPublished, onChanged }: {
  owner: VideoStudioOwner; images: string[]; open: boolean; initialJob: ProductVideoJobRow | null; publishedUrls: string[];
  onClose: () => void; onPublished: (videos: MscVideo[], url: string, on: boolean) => void; onChanged: () => void;
}) {
  const isAff = owner.kind === "affiliate";
  const ownerRef = React.useMemo(() => ({ kind: owner.kind, id: owner.id }), [owner.kind, owner.id]);
  const seeded = React.useRef<string | null>(null);
  const [info, setInfo] = React.useState<VideoStudioInfo | null>(null);
  const [step, setStep] = React.useState<Step>("settings");
  const [opts, setOpts] = React.useState<ProductVideoOptions>(defaultVideoOptions("tr"));
  const [job, setJob] = React.useState<ProductVideoJobRow | null>(null);
  const [script, setScript] = React.useState<ProductVideoScript | null>(null);
  const [busy, setBusy] = React.useState<null | "draft" | "save" | "render" | "cancel" | "publish">(null);
  const [eleven, setEleven] = React.useState<{ id: string; name: string; labels: string }[] | null>(null);
  const [picking, setPicking] = React.useState(false);
  // AI hareketli video: klip kaynağı açılır, bütçe tavanı en az 5 $ (5-6 sahne × klip + ilk kare).
  const setMode = (mode: "photo" | "ai") => setOpts((o) => ({
    ...o, mode,
    sources: { ...o.sources, aiClip: mode === "ai" ? (o.sources.aiClip === "off" ? "economy" : o.sources.aiClip) : o.sources.aiClip },
    budgetUsd: mode === "ai" ? Math.max(o.budgetUsd, 5) : o.budgetUsd,
  }));
  // Şablon seçilince önerilen süre/biçim/görünüm uygulanır (sonra değiştirilebilir).
  const applyTemplate = (t: VideoTemplate) => setOpts((o) => ({
    ...o, template: t.id,
    ...(t.defaults?.length ? { length: t.defaults.length } : {}),
    ...(t.defaults?.aspect ? { aspect: t.defaults.aspect } : {}),
    ...(t.defaults?.look ? { look: { ...normalizeLook(o.look), ...t.defaults.look } } : {}),
  }));

  React.useEffect(() => {
    if (!open) return;
    getVideoStudioInfo(ownerRef).then((r) => {
      if ("error" in r) { toast.error(r.error); return; }
      setInfo(r);
      // Yeni video: varsayılan dil sahibin dili (affiliate: ürünün içerik dili). Platform görseli kullanımı riskli olduğundan
      // affiliate'te stok video anahtarı varsa stok sahneler varsayılan açık (kullanıcı kapatabilir). Sahip başına BİR kez
      // (pencere yeniden açılınca kullanıcının ayarları korunur). MSC'de dokunulmaz (başlangıç "tr" varsayılanı, eski davranış).
      if (r.affiliate && !initialJob && seeded.current !== ownerRef.id) {
        seeded.current = ownerRef.id;
        const d0 = defaultVideoOptions(r.defaultLang);
        // Varsayılan ses bu hesapta/sunucuda yoksa (ör. Almanca → Gemini sesi, Gemini anahtarı yok) kullanılabilir ilk sese geç.
        const usable = VOICES.find((v) => voiceFits(v, d0.lang) && (v.provider === "gemini" ? r.keys.gemini : v.provider === "ema" ? r.engines.ema : r.engines.piper.includes(v.id)));
        const d = usable ? { ...d0, voice: { provider: usable.provider, voiceId: usable.id } } : d0;
        setOpts(r.keys.pexels || r.keys.pixabay ? { ...d, sources: { ...d.sources, stock: true } } : d);
      }
    });
    if (initialJob) {
      setJob(initialJob); setOpts(initialJob.options); setScript(initialJob.script);
      setStep(initialJob.status === "script" ? "script" : "render");
    } else { setJob(null); setScript(null); setStep("settings"); }
  }, [open, ownerRef, initialJob]);

  // Üretim sürerken 3 sn'de bir durum.
  const live = job && (job.status === "queued" || job.status === "rendering");
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { if (!live) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [live]);
  React.useEffect(() => {
    if (!live || !job) return;
    const t = setInterval(async () => {
      const j = await getVideoJobAction(job.id);
      if (j) { setJob(j); if (j.status !== "queued" && j.status !== "rendering") onChanged(); }
    }, 3000);
    return () => clearInterval(t);
  }, [live, job, onChanged]);

  const imageCount = Math.max(1, Math.min(10, info?.imageCount ?? images.length));
  const voices = VOICES.filter((v) => voiceFits(v, opts.lang) && (v.provider === "gemini" ? !!info?.keys.gemini : v.provider === "ema" ? !!info?.engines.ema : v.provider === "piper" ? !!info?.engines.piper.includes(v.id) : true));
  const setVoice = (value: string) => {
    const [provider, voiceId] = value.split(":") as [ProductVideoOptions["voice"]["provider"], string];
    setOpts((o) => ({ ...o, voice: { provider, voiceId } }));
    if (provider === "elevenlabs" && !eleven) getElevenVoicesAction().then((r) => (r.ok ? setEleven(r.voices ?? []) : toast.error(r.error ?? "ElevenLabs sesleri alınamadı")));
  };
  const setLang = (lang: string) => setOpts((o) => {
    const keep = VOICES.find((v) => v.provider === o.voice.provider && v.id === o.voice.voiceId);
    const ok = o.voice.provider === "elevenlabs" || (keep && voiceFits(keep, lang));
    const next = VOICES.find((v) => voiceFits(v, lang) && (v.provider === "gemini" ? !!info?.keys.gemini : v.provider === "ema" ? !!info?.engines.ema : !!info?.engines.piper.includes(v.id)));
    return { ...o, lang, voice: ok ? o.voice : next ? { provider: next.provider, voiceId: next.id } : o.voice };
  });

  // Sunucu eylemi istisna fırlatırsa (zaman aşımı / bağlantı / eski sürüm sekmesi) düğme sonsuza dek "yazılıyor…" kalıyordu → yakala, bildir.
  const fail = (e: unknown) => toast.error(/Server Action|deployment/i.test(String((e as Error)?.message ?? "")) ? "Panel güncellendi; sayfayı yenileyip tekrar deneyin." : "Sunucuya ulaşılamadı ya da yanıt çok uzun sürdü; tekrar deneyin.");
  const draft = async () => {
    setBusy("draft");
    try {
      const r = await draftVideoScriptAction(ownerRef, opts);
      if (!r.ok || !r.job) { toast.error(r.error ?? "Senaryo yazılamadı"); return; }
      setJob(r.job); setOpts(r.job.options); setScript(r.job.script); setStep("script"); onChanged();
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const save = async (quiet = false): Promise<ProductVideoJobRow | null> => {
    if (!job || !script) return null;
    setBusy("save");
    try {
      const r = await saveVideoScriptAction(job.id, script, opts);
      if (!r.ok || !r.job) { toast.error(r.error ?? "Kaydedilemedi"); return null; }
      setJob(r.job); setScript(r.job.script); setOpts(r.job.options);
      if (!quiet) toast.success("Senaryo kaydedildi");
      return r.job;
    } catch (e) { fail(e); return null; } finally { setBusy(null); }
  };
  const render = async () => {
    const saved = await save(true);
    if (!saved) return;
    setBusy("render");
    try {
      const r = await renderVideoAction(saved.id);
      if (!r.ok || !r.job) { toast.error(r.error ?? "Başlatılamadı"); return; }
      setJob(r.job); setStep("render"); onChanged();
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const cancel = async () => {
    if (!job) return;
    setBusy("cancel");
    await cancelVideoAction(job.id);
    const j = await getVideoJobAction(job.id);
    setBusy(null);
    if (j) setJob(j);
    onChanged();
  };

  const est = script ? estimateVideo(script, opts) : null;
  const updScene = (i: number, patch: Partial<VideoScene>) => setScript((s) => s && { ...s, scenes: s.scenes.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const moveScene = (i: number, d: -1 | 1) => setScript((s) => {
    if (!s) return s; const j = i + d; if (j < 0 || j >= s.scenes.length) return s;
    const n = [...s.scenes]; [n[i], n[j]] = [n[j], n[i]]; return { ...s, scenes: n };
  });

  const published = !!job?.output && publishedUrls.includes(job.output.url);
  const addToCard = async () => {
    if (!job?.output) return;
    setBusy("publish");
    const r = await setVideoJobPublishedAction(job.id, true).catch((e) => { fail(e); return null; });
    setBusy(null);
    if (!r) return;
    // Affiliate: video ürüne kaydedilip site güncellemesi başarısız olabilir → liste yine de güncellenir.
    if (r.videos) onPublished(r.videos, job.output.url, true);
    if (!r.ok || !r.videos) { toast.error(r.error ?? "Yayına alınamadı"); return; }
    toast.success(publishedToast(true, r.sites ?? 0, isAff));
    onClose();
  };

  const title = <span className="flex items-center gap-2"><Clapperboard className="size-4" /> AI ile ürün videosu</span>;
  return (
    <Modal open={open} onClose={onClose} title={title} className="max-w-4xl">
      {!info ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p> : (
        <div className="space-y-5">
          <ol className="flex flex-wrap gap-2 text-xs" aria-label="Adımlar">
            {(["settings", "script", "render"] as Step[]).map((s, i) => {
              // Adımlar arasında serbest geçiş: senaryo yazıldıysa Senaryo'ya, üretim başladıysa Üretim'e dönülebilir. Ayarlara
              // dönmek senaryoyu silmez; görünüm ayarları değişince "Senaryoya dön" ile yeniden yazmadan devam edilir.
              const can = s === "settings" || (s === "script" && !!script) || (s === "render" && !!job && job.status !== "script");
              return (
                <li key={s}>
                  <button type="button" disabled={!can} onClick={() => setStep(s)} aria-current={step === s ? "step" : undefined}
                    className={`rounded-full border px-2.5 py-1 ${step === s ? "border-primary bg-primary/10 font-medium text-primary" : can ? "text-foreground hover:bg-muted" : "cursor-not-allowed text-muted-foreground opacity-60"}`}>
                    {i + 1}. {s === "settings" ? "Ayarlar" : s === "script" ? "Senaryo" : "Üretim"}
                  </button>
                </li>
              );
            })}
          </ol>

          {step === "settings" && (
            <div className="space-y-4">
              {!info.aiReady && <Warn>Senaryo için bir AI modeli gerekli: Entegrasyonlar &gt; Yapay Zeka.</Warn>}
              {info.imageCount === 0 && <Warn>{isAff ? "Üründe görsel yok. Önce ürünü yeniden toplayın ya da sayfa HTML'ini yükleyin." : "Üründe kayıtlı fotoğraf yok. Önce fotoğraf ekleyip ürünü kaydedin."}</Warn>}
              {info.affiliate?.isOffer && <Warn>Bu ürün başka bir ürünün teklifi; sitede ana ürünün inceleme sayfasında platform düğmesi olarak görünür. Videoyu ana ürünün detayında üretin.</Warn>}
              {info.affiliate && <AffiliateImageNotice kind={info.affiliate.kind} platform={info.affiliate.platform} />}
              <Field label="Video tarzı">
                <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Video tarzı">
                  {templatesFor(owner.kind).map((t) => {
                    const on = templateById(opts.template).id === t.id;
                    return (
                      <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => applyTemplate(t)}
                        className={`flex flex-col items-start gap-0.5 rounded-lg border p-2.5 text-left transition ${on ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted"}`}>
                        <span className="text-sm font-medium">{t.label}</span>
                        <span className="text-xs text-muted-foreground">{t.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field label="Video türü">
                <Segmented value={opts.mode ?? "photo"} onChange={(v) => setMode(v as "photo" | "ai")} items={[
                  { value: "photo", label: "Fotoğraflardan (ücretsiz) — ürün fotoğrafları, hareket efekti, seslendirme" },
                  { value: "ai", label: "AI hareketli video (fal.ai, ücretli) — her sahne gerçek hareketli klip" },
                ]} />
                {opts.mode === "ai" && (
                  <div className="mt-2 space-y-2">
                    {!info.keys.fal && <Warn>AI hareketli video için Entegrasyonlar'da fal.ai anahtarı gerekli.</Warn>}
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span>Klip kalitesi:</span>
                      <select className="h-8 rounded-md border bg-background px-2 text-sm" value={opts.sources.aiClip === "quality" ? "quality" : "economy"} onChange={(e) => setOpts((o) => ({ ...o, sources: { ...o.sources, aiClip: e.target.value as "economy" | "quality" } }))}>
                        <option value="economy">{AI_CLIP_MODELS.economy.label} · ~0,24 $/sahne</option>
                        <option value="quality">{AI_CLIP_MODELS.quality.label} · ~0,46 $/sahne</option>
                      </select>
                    </div>
                    <p className="text-xs text-muted-foreground">Her sahne için önce ürün ve yardımcı ürün fotoğraflarından ilk kare oluşturulur (ör. masada kutu, yanında A4 kâğıt ve film), sonra o kareden notunuzdaki hareketi yapan 5 sn'lik video üretilir. Kısa (~45 sn) video ≈ 5-6 sahne. Üretim sahne başına 1-5 dk sürer.</p>
                    <Warn>AI videoda ürünün şekli/rengi/düğmeleri gerçeğinden farklı görünebilir; bu Google Merchant'ta &quot;yanlış beyan&quot; sayılır. Videoyu yayından önce izleyin; hatalı sahneyi senaryoda değiştirip yeniden üretin (diğer sahneler tekrar ücretlenmez).</Warn>
                  </div>
                )}
              </Field>

              {!isAff && <fieldset className="space-y-2 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">Yardımcı ürünler (isteğe bağlı)</legend>
                <p className="text-xs text-muted-foreground">Ana ürünle birlikte anlatılacak ürünler; ör. laminasyon makinesi için laminasyon filmi. Fotoğrafları sahnelerde kullanılabilir. En çok 4.</p>
                <div className="flex flex-wrap items-center gap-2">
                  {(opts.companions ?? []).map((c) => (
                    <span key={c.id} className="flex max-w-xs items-center gap-2 rounded-full border bg-muted/40 py-1 pl-1 pr-2 text-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {c.images[0] ? <img src={c.images[0]} alt="" className="size-6 rounded-full bg-white object-contain" /> : <span className="size-6 rounded-full bg-muted" />}
                      <span className="truncate">{c.name}</span>
                      <button type="button" aria-label={`${c.name} çıkar`} onClick={() => setOpts((o) => ({ ...o, companions: (o.companions ?? []).filter((x) => x.id !== c.id) }))}><X className="size-3.5" /></button>
                    </span>
                  ))}
                  <Button type="button" size="sm" variant="outline" onClick={() => setPicking(true)}><Plus className="size-4" /> Ürün seç</Button>
                </div>
                <Field label="Not">
                  <textarea className="min-h-[60px] w-full rounded-md border bg-background p-2 text-sm" maxLength={400} value={opts.companionNote ?? ""} onChange={(e) => setOpts((o) => ({ ...o, companionNote: e.target.value }))}
                    placeholder="Ör. Bu laminasyon filmini bu makineyle kullanırken tanıt; A4 belgeyi filme yerleştirip makineden geçirmeyi göster." />
                </Field>
                {templateById(opts.template).needsCompanion && !(opts.companions ?? []).length && <Warn>&quot;{templateById(opts.template).label}&quot; tarzı için en az bir yardımcı ürün seçin.</Warn>}
              </fieldset>}
              {!isAff && <MscPickerModal open={picking} onClose={() => setPicking(false)} max={4} title="Yardımcı ürünleri seç"
                initial={(opts.companions ?? []).map((c) => ({ id: c.id, name: c.name, image: c.images[0] ?? null, brand: null, sku: null }))}
                onApply={(ps) => { setOpts((o) => ({ ...o, companions: ps.filter((p) => p.id !== owner.id).slice(0, 4).map((p) => ({ id: p.id, name: p.name, images: p.image ? [p.image] : [] })) })); setPicking(false); }} />}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Dil">
                  <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={opts.lang} onChange={(e) => setLang(e.target.value)}>
                    {VIDEO_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                  </select>
                </Field>
                <Field label="Ses">
                  <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={`${opts.voice.provider}:${opts.voice.voiceId}`} onChange={(e) => setVoice(e.target.value)}>
                    {voices.map((v) => <option key={`${v.provider}:${v.id}`} value={`${v.provider}:${v.id}`}>{v.label}</option>)}
                    {info.keys.elevenlabs && <option value={`elevenlabs:${opts.voice.provider === "elevenlabs" ? opts.voice.voiceId : ""}`}>ElevenLabs — hesabınızdaki sesler (ücretli)</option>}
                  </select>
                  {opts.voice.provider === "elevenlabs" && (
                    eleven ? (
                      <select className="mt-2 h-9 w-full rounded-md border bg-background px-2 text-sm" value={opts.voice.voiceId} onChange={(e) => setOpts((o) => ({ ...o, voice: { provider: "elevenlabs", voiceId: e.target.value } }))}>
                        <option value="">Ses seçin…</option>
                        {eleven.map((v) => <option key={v.id} value={v.id}>{v.name}{v.labels ? ` — ${v.labels}` : ""}</option>)}
                      </select>
                    ) : <p className="mt-1 text-xs text-muted-foreground">Sesler yükleniyor…</p>
                  )}
                  {!voices.some((v) => v.free) && opts.voice.provider !== "elevenlabs" && <p className="mt-1 text-xs text-muted-foreground">Bu dil için sunucuda ücretsiz ses yok; Gemini ya da ElevenLabs kullanılır.</p>}
                </Field>
                <Field label="Süre">
                  <Segmented value={opts.length} onChange={(v) => setOpts((o) => ({ ...o, length: v as ProductVideoOptions["length"] }))} items={Object.entries(LENGTHS).map(([k, v]) => ({ value: k, label: v.label }))} />
                </Field>
                <Field label="Biçim">
                  <Segmented value={opts.aspect} onChange={(v) => setOpts((o) => ({ ...o, aspect: v as ProductVideoOptions["aspect"] }))} items={[{ value: "16:9", label: "Yatay 16:9 (site, YouTube)" }, { value: "9:16", label: "Dikey 9:16 (Shorts, Reels)" }]} />
                </Field>
              </div>

              <fieldset className="space-y-2 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">Görüntü kaynakları</legend>
                <label className="flex items-center gap-2 text-sm opacity-80"><input type="checkbox" checked disabled className="size-4" /> Ürün fotoğrafları — yavaş yakınlaşma ve kayma (ücretsiz, her zaman)</label>
                {isAff && <p className="-mt-1 pl-6 text-xs text-muted-foreground">Platform görsellerinin yerine stok video ya da AI sahne görseli kullanmak için aşağıdakileri açın; senaryoda her sahnenin görüntüsünü ayrıca değiştirebilirsiniz.</p>}
                {!isAff && <Check checked={!!opts.sources.ownClips} disabled={!info.ownVideos.length} onChange={(v) => setOpts((o) => ({ ...o, sources: { ...o.sources, ownClips: v } }))}
                  label={`Ürünün kendi videoları — karttaki video dosyalarından kesitler (ücretsiz)${info.ownVideos.length ? ` · ${info.ownVideos.length} video` : ""}`}
                  hint={info.ownVideos.length ? "Gerçek kullanım görüntüsü; AI hangi sahnede hangi videonun kaçıncı saniyesini kullanacağını önerir, senaryoda değiştirebilirsiniz." : "Kartta yüklü video dosyası yok (Fotoğraf & Video > Video dosyası yükle). YouTube videoları kullanılamaz."} />}
                <Check checked={opts.sources.stock} disabled={!info.keys.pexels && !info.keys.pixabay} onChange={(v) => setOpts((o) => ({ ...o, sources: { ...o.sources, stock: v } }))}
                  label="Stok video — kullanım ortamı görüntüleri (Pexels / Pixabay, ücretsiz)" hint={!info.keys.pexels && !info.keys.pixabay ? "Pexels ya da Pixabay anahtarı gerekli (Entegrasyonlar)." : "Ürünün kendisi değil; ofis, masa, eller gibi genel sahneler."} />
                <Check checked={opts.sources.aiImage} disabled={!info.keys.gemini} onChange={(v) => setOpts((o) => ({ ...o, sources: { ...o.sources, aiImage: v } }))}
                  label="AI sahne görseli (Gemini, ~0,07 $/görsel)" hint={!info.keys.gemini ? "Gemini anahtarı gerekli." : "Ürün fotoğrafı referans verilir; ürün değiştirilmez."} />
                {opts.mode !== "ai" && <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={info.keys.fal ? "" : "opacity-60"}>AI kullanım klibi (fal.ai):</span>
                  <select disabled={!info.keys.fal} className="h-8 rounded-md border bg-background px-2 text-sm" value={opts.sources.aiClip} onChange={(e) => setOpts((o) => ({ ...o, sources: { ...o.sources, aiClip: e.target.value as ProductVideoOptions["sources"]["aiClip"] } }))}>
                    <option value="off">Kapalı</option>
                    <option value="economy">{AI_CLIP_MODELS.economy.label} · ~0,20 $/klip</option>
                    <option value="quality">{AI_CLIP_MODELS.quality.label} · ~0,42 $/klip</option>
                  </select>
                  {opts.sources.aiClip !== "off" && <label className="flex items-center gap-1">en çok <Input type="number" min={1} max={6} value={opts.maxAiClips} onChange={(e) => setOpts((o) => ({ ...o, maxAiClips: Math.max(1, Math.min(6, Number(e.target.value) || 1)) }))} className="h-8 w-16" /> klip</label>}
                  {!info.keys.fal && <span className="text-xs text-muted-foreground">fal.ai anahtarı gerekli.</span>}
                </div>}
                {opts.sources.aiClip !== "off" && opts.mode !== "ai" && <Warn>AI klibi ürünü gerçekte olmayan bir özellikle gösterebilir. Bu Google Merchant'ta &quot;yanlış beyan&quot; sayılır. Videoyu yayından önce mutlaka izleyin.</Warn>}
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
                <Field label="Bütçe tavanı (USD)">
                  <Input type="number" min={0} max={50} step={0.5} value={opts.budgetUsd} onChange={(e) => setOpts((o) => ({ ...o, budgetUsd: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }))} />
                  <p className="mt-1 text-xs text-muted-foreground">Aşılacaksa sahne ürün fotoğrafına düşer.</p>
                </Field>
                <Field label="Ek yönlendirme (isteğe bağlı)">
                  <textarea className="min-h-[72px] w-full rounded-md border bg-background p-2 text-sm" maxLength={400} value={opts.brief ?? ""} onChange={(e) => setOpts((o) => ({ ...o, brief: e.target.value }))}
                    placeholder="Ör. ofiste A4 belge laminasyonu, öğretmenler için ipuçları, güvenlik uyarısı" />
                </Field>
              </div>
              <LookSettings opts={opts} setOpts={setOpts} />

              {voices.length + (info.keys.elevenlabs ? 1 : 0) === 0 && (
                <Warn>{VIDEO_LANGS.find((l) => l.code === opts.lang)?.label ?? opts.lang} için kullanılabilir ses yok: sunucuda ücretsiz ses yalnız Türkçe ve İngilizce. Entegrasyonlar&apos;dan Gemini ya da ElevenLabs anahtarı ekleyin veya dili değiştirin.</Warn>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                {script && <Button type="button" variant="outline" onClick={() => setStep("script")}>Senaryoya dön (yeniden yazmadan)</Button>}
                <Button type="button" onClick={draft} disabled={busy !== null || !info.aiReady || info.imageCount === 0 || !!info.affiliate?.isOffer || (opts.mode === "ai" && !info.keys.fal) || (templateById(opts.template).needsCompanion && !(opts.companions ?? []).length) || (opts.voice.provider === "elevenlabs" && !opts.voice.voiceId) || voices.length + (info.keys.elevenlabs ? 1 : 0) === 0}>
                  {busy === "draft" ? <><Loader2 className="size-4 animate-spin" /> Senaryo yazılıyor…</> : <><Sparkles className="size-4" /> Senaryo yaz</>}
                </Button>
              </div>
            </div>
          )}

          {step === "script" && script && (
            <div className="space-y-4">
              <Field label="Video başlığı (açılışta görünür)">
                <Input value={script.title} maxLength={100} onChange={(e) => setScript({ ...script, title: e.target.value })} />
              </Field>
              <ol className="space-y-3">
                {script.scenes.map((s, i) => (
                  <li key={s.id} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{i + 1}</span>
                      <Input value={s.heading} maxLength={60} onChange={(e) => updScene(i, { heading: e.target.value })} placeholder="Ekran başlığı" className="h-8 max-w-xs" />
                      <div className="ml-auto flex items-center gap-1">
                        <Button type="button" size="icon" variant="ghost" disabled={i === 0} onClick={() => moveScene(i, -1)} aria-label="Yukarı al"><ArrowUp className="size-4" /></Button>
                        <Button type="button" size="icon" variant="ghost" disabled={i === script.scenes.length - 1} onClick={() => moveScene(i, 1)} aria-label="Aşağı al"><ArrowDown className="size-4" /></Button>
                        <Button type="button" size="icon" variant="ghost" disabled={script.scenes.length <= 2} onClick={() => setScript({ ...script, scenes: script.scenes.filter((_, k) => k !== i) })} aria-label="Sahneyi sil"><Trash2 className="size-4 text-destructive" /></Button>
                      </div>
                    </div>
                    <textarea className="min-h-[60px] w-full rounded-md border bg-background p-2 text-sm" maxLength={500} value={s.narration} onChange={(e) => updScene(i, { narration: e.target.value })} aria-label={`Sahne ${i + 1} anlatımı`} />
                    <VisualEditor visual={s.visual} images={images} imageCount={imageCount} opts={opts} onChange={(visual) => updScene(i, { visual })} />
                  </li>
                ))}
              </ol>
              <Button type="button" variant="outline" size="sm" disabled={script.scenes.length >= 16} onClick={() => setScript({ ...script, scenes: [...script.scenes, { id: `s${Date.now().toString(36)}`, heading: "", narration: "", visual: { kind: "product", image: script.scenes.length % imageCount } }] })}>
                <Plus className="size-4" /> Sahne ekle
              </Button>
              <details className="rounded-lg border p-3">
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium"><Settings2 className="size-4" /> Görünüm ve teknik ayarlar <span className="font-normal text-muted-foreground">— senaryoyu değiştirmez, yeniden yazmadan ayarlanır</span></summary>
                <div className="mt-3"><LookSettings opts={opts} setOpts={setOpts} bare /></div>
              </details>
              {est && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg bg-muted/50 p-3 text-sm">
                  <span>Tahmini süre: <b>{Math.floor(est.seconds / 60)} dk {est.seconds % 60} sn</b></span>
                  <span>Tahmini maliyet: <b>{est.costUsd ? usd(est.costUsd) : "Ücretsiz"}</b>{est.parts.length > 0 && <span className="text-muted-foreground"> ({est.parts.map((p) => `${p.label} ${usd(p.usd)}`).join(" · ")})</span>}</span>
                  {est.costUsd > opts.budgetUsd && <span className="text-amber-700 dark:text-amber-400">Bütçe tavanını ({usd(opts.budgetUsd)}) aşan sahneler ürün fotoğrafına düşer.</span>}
                </div>
              )}
              <p className="text-xs text-muted-foreground">{isAff ? "Videoda ürünün platformdan toplanan görselleri kullanılır." : "Videoda kayıtlı ürün fotoğrafları kullanılır; kaydedilmemiş fotoğraf değişiklikleri dahil olmaz."}</p>
              <div className="flex flex-wrap justify-between gap-2">
                <Button type="button" variant="ghost" onClick={() => setStep("settings")}><RotateCcw className="size-4" /> Ayarlar / yeniden yaz</Button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => save()} disabled={busy !== null}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
                  <Button type="button" onClick={render} disabled={busy !== null || script.scenes.some((s) => !s.narration.trim())}>
                    {busy === "render" ? <><Loader2 className="size-4 animate-spin" /> Başlatılıyor…</> : <><Wand2 className="size-4" /> Videoyu üret</>}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {step === "render" && job && (
            <div className="space-y-4">
              {(job.status === "queued" || job.status === "rendering") && (
                <div className="space-y-3 rounded-lg border p-4">
                  <p className="flex items-center gap-2 text-sm font-medium"><Loader2 className="size-4 animate-spin text-primary" /> {STAGE[job.progress.stage ?? "queued"] ?? "Hazırlanıyor"}{job.progress.total ? ` · ${job.progress.done ?? 0}/${job.progress.total}` : ""}</p>
                  <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct(job)}>
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.max(3, pct(job))}%` }} />
                  </div>
                  {job.progress.message && <p className="text-xs text-muted-foreground">{job.progress.message}</p>}
                  <p className="text-xs text-muted-foreground">
                    {job.progress.startedAt ? <>Geçen süre <b className="tabular-nums">{clock(now - job.progress.startedAt)}</b> · </> : null}
                    Kısa (~45 sn) video genelde 1-2 dakikada hazır olur; AI klip varsa klip başına 1-5 dakika eklenir. Pencereyi kapatabilirsiniz, üretim arka planda sürer.
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={cancel} disabled={busy === "cancel"}><X className="size-4" /> İptal et</Button>
                </div>
              )}
              {job.status === "done" && job.output && (
                <div className="space-y-3">
                  <div className={`overflow-hidden rounded-lg bg-black ${job.options.aspect === "9:16" ? "mx-auto aspect-[9/16] max-h-[60dvh]" : "aspect-video"}`}>
                    <video src={job.output.url} poster={job.output.poster ?? undefined} controls playsInline className="size-full" />
                  </div>
                  <p className="text-sm text-muted-foreground">{Math.round(job.output.durationSec)} sn · {formatBytes(job.output.sizeBytes)} · maliyet {job.costUsd ? usd(job.costUsd) : "ücretsiz"}</p>
                  {job.output.aiClips > 0 && <Warn>Bu videoda {job.output.aiClips} AI klibi var. Ürünün şekli, rengi ve düğmeleri gerçeğiyle aynı mı? Değilse o sahneyi ürün fotoğrafına çevirip yeniden üretin.</Warn>}
                </div>
              )}
              {(job.status === "failed" || job.status === "cancelled") && <Warn>{job.status === "cancelled" ? "Üretim iptal edildi." : `Video üretilemedi: ${job.error ?? "bilinmeyen hata"}`}</Warn>}
              {job.notes.length > 0 && (
                <details className="rounded-lg border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Üretim notları ({job.notes.length})</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">{job.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                </details>
              )}
              <div className="flex flex-wrap justify-between gap-2">
                {job.status !== "queued" && job.status !== "rendering" ? <Button type="button" variant="ghost" onClick={() => setStep("script")}><RotateCcw className="size-4" /> Senaryoyu düzenle</Button> : <span />}
                {job.status === "done" && (published
                  ? <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400"><CheckIcon className="size-4" /> Üründe yayında</span>
                  : <Button type="button" onClick={addToCard} disabled={busy !== null}>{busy === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Sitede yayınla</Button>)}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

const pct = (j: ProductVideoJobRow) => {
  const p = j.progress, n = p.total || 1, d = p.done ?? 0;
  if (p.stage === "voice") return 6;
  if (p.stage === "visuals") return 12 + Math.round((d / n) * 20);
  if (p.stage === "render") return 35 + Math.round((d / n) * 45);
  if (p.stage === "compose") return 85;
  return 2;
};

function VisualEditor({ visual, images, imageCount, opts, onChange }: { visual: VideoVisual; images: string[]; imageCount: number; opts: ProductVideoOptions; onChange: (v: VideoVisual) => void }) {
  const comps = opts.companions ?? [];
  const own = opts.sources.ownClips ? opts.ownVideos ?? [] : [];
  const kinds: VideoVisual["kind"][] = ["product", ...(comps.length ? ["companion" as const] : []), ...(own.length ? ["own_clip" as const] : []), ...(opts.sources.stock ? ["stock" as const] : []), ...(opts.sources.aiImage ? ["ai_image" as const] : []), ...(opts.sources.aiClip !== "off" ? ["ai_clip" as const] : [])];
  const img = "image" in visual ? visual.image : 0;
  const setKind = (k: VideoVisual["kind"]) => onChange(
    k === "product" ? { kind: "product", image: img } : k === "stock" ? { kind: "stock", query: "" } : k === "ai_image" ? { kind: "ai_image", prompt: "" }
      : k === "companion" ? { kind: "companion", product: 0, image: 0 } : k === "own_clip" ? { kind: "own_clip", video: 0, start: 0 } : { kind: "ai_clip", image: img, prompt: "" });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <select className="h-8 rounded-md border bg-background px-2 text-sm" value={visual.kind} onChange={(e) => setKind(e.target.value as VideoVisual["kind"])} aria-label="Görüntü türü">
        {kinds.map((k) => <option key={k} value={k}>{visualLabel[k]}</option>)}
      </select>
      {(visual.kind === "product" || visual.kind === "ai_clip") && (
        <div className="flex gap-1" role="radiogroup" aria-label="Ürün fotoğrafı">
          {Array.from({ length: imageCount }, (_, k) => (
            <button key={k} type="button" role="radio" aria-checked={img === k} aria-label={`Fotoğraf ${k + 1}`} onClick={() => onChange({ ...visual, image: k } as VideoVisual)}
              className={`size-9 overflow-hidden rounded border bg-white ${img === k ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {images[k] ? <img src={images[k]} alt="" className="size-full object-contain" /> : <span className="text-xs">{k + 1}</span>}
            </button>
          ))}
        </div>
      )}
      {visual.kind === "companion" && (
        <>
          {comps.length > 1 && (
            <select className="h-8 max-w-[220px] rounded-md border bg-background px-2 text-sm" value={visual.product} onChange={(e) => onChange({ kind: "companion", product: Number(e.target.value), image: 0 })} aria-label="Yardımcı ürün">
              {comps.map((c, k) => <option key={c.id} value={k}>{c.name}</option>)}
            </select>
          )}
          <div className="flex gap-1" role="radiogroup" aria-label="Yardımcı ürün fotoğrafı">
            {(comps[visual.product]?.images ?? []).map((u, k) => (
              <button key={k} type="button" role="radio" aria-checked={visual.image === k} aria-label={`Fotoğraf ${k + 1}`} onClick={() => onChange({ ...visual, image: k })}
                className={`size-9 overflow-hidden rounded border bg-white ${visual.image === k ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt="" className="size-full object-contain" />
              </button>
            ))}
          </div>
        </>
      )}
      {visual.kind === "own_clip" && (
        <>
          <select className="h-8 max-w-[240px] rounded-md border bg-background px-2 text-sm" value={visual.video} onChange={(e) => onChange({ ...visual, video: Number(e.target.value) })} aria-label="Video">
            {own.map((v, k) => <option key={v.url} value={k}>{v.title}</option>)}
          </select>
          <label className="flex items-center gap-1">başlangıç <Input type="number" min={0} max={3600} value={visual.start} onChange={(e) => onChange({ ...visual, start: Math.max(0, Math.min(3600, Math.round(Number(e.target.value) || 0))) })} className="h-8 w-20" /> sn</label>
        </>
      )}
      {visual.kind === "stock" && <Input value={visual.query} maxLength={80} onChange={(e) => onChange({ kind: "stock", query: e.target.value })} placeholder="İngilizce arama, ör. laminating documents office" className="h-8 min-w-[240px] flex-1" />}
      {(visual.kind === "ai_image" || visual.kind === "ai_clip") && (
        <Input value={visual.prompt} maxLength={400} onChange={(e) => onChange({ ...visual, prompt: e.target.value } as VideoVisual)}
          placeholder={visual.kind === "ai_clip" ? "Hareket (İngilizce), ör. a hand slides an A4 sheet into the laminator" : "Sahne (İngilizce), ör. laminator on a tidy office desk"} className="h-8 min-w-[240px] flex-1" />
      )}
      {visual.kind === "ai_clip" && (
        <div className="flex w-full flex-wrap items-center gap-2">
          <Input value={visual.frame ?? ""} maxLength={400} onChange={(e) => onChange({ ...visual, frame: e.target.value || undefined })}
            placeholder="İlk kare (İngilizce, isteğe bağlı), ör. a closed laminator box on a desk, an A4 sheet and a pouch next to it" className="h-8 min-w-[240px] flex-1" />
          {comps.length > 0 && comps.map((c, k) => (
            <label key={c.id} className="flex items-center gap-1 text-xs">
              <input type="checkbox" className="size-3.5" checked={(visual.companions ?? []).includes(k)} onChange={(e) => onChange({ ...visual, companions: e.target.checked ? [...(visual.companions ?? []), k] : (visual.companions ?? []).filter((x) => x !== k) })} />
              <span className="max-w-[140px] truncate">{c.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><p className="text-sm font-medium">{label}</p>{children}</div>;
}
function Warn({ children }: { children: React.ReactNode }) {
  return <p className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><TriangleAlert className="mt-0.5 size-4 shrink-0" /><span>{children}</span></p>;
}
function Check({ checked, disabled, onChange, label, hint }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className={`flex items-start gap-2 text-sm ${disabled ? "opacity-60" : ""}`}>
      <input type="checkbox" className="mt-0.5 size-4" checked={checked && !disabled} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    </label>
  );
}
function Segmented({ value, onChange, items }: { value: string; onChange: (v: string) => void; items: { value: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup">
      {items.map((it) => (
        <button key={it.value} type="button" role="radio" aria-checked={value === it.value} onClick={() => onChange(it.value)}
          className={`rounded-md border px-2.5 py-1.5 text-xs ${value === it.value ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted"}`}>{it.label}</button>
      ))}
    </div>
  );
}

/** Ürünün geçmiş AI video üretimleri (Fotoğraf & Video sekmesinde). "Sitede yayınla" anahtarı videoyu ürünün video
 *  listesine ekler/çıkarır; ürün kaydedilince sitelere gider. */
export function ProductVideoJobs({ jobs, publishedUrls, onOpen, onPublished, onDeleted, affiliate }: {
  jobs: ProductVideoJobRow[]; publishedUrls: string[]; onOpen: (j: ProductVideoJobRow) => void; onPublished: (videos: MscVideo[], url: string, on: boolean) => void; onDeleted: () => void;
  /** Affiliate ürün: seçim yayındaki sitelerde hemen güncellenir. */
  affiliate?: boolean;
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!jobs.length) return null;
  const toggle = async (j: ProductVideoJobRow, on: boolean) => {
    setBusy(j.id);
    const r = await setVideoJobPublishedAction(j.id, on).catch(() => ({ ok: false as const, videos: undefined, sites: 0, error: "Sunucuya ulaşılamadı; sayfayı yenileyip tekrar deneyin." }));
    setBusy(null);
    if (r.videos) onPublished(r.videos, j.output!.url, on);
    if (!r.ok || !r.videos) { toast.error(r.error ?? "Değiştirilemedi"); return; }
    toast.success(publishedToast(on, r.sites ?? 0, affiliate));
  };
  const label: Record<ProductVideoJobRow["status"], string> = { script: "Senaryo", queued: "Sırada", rendering: "Üretiliyor", done: "Hazır", failed: "Hata", cancelled: "İptal" };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">AI video üretimleri</p>
        <p className="text-xs text-muted-foreground">{affiliate ? "Yayınlanacakları seçin; seçim hemen kaydedilir ve ürünün yayında olduğu sitelerde güncellenir." : "Yayınlanacakları seçin; seçim hemen kaydedilir ve birkaç dakika içinde sitelere gider."}</p>
      </div>
      <ul className="divide-y rounded-lg border">
        {jobs.map((j) => (
          <li key={j.id} className="flex flex-wrap items-center gap-3 p-2 text-sm">
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${j.status === "done" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : j.status === "failed" ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" : "bg-muted"}`}>{label[j.status]}</span>
            <span className="min-w-0 flex-1 truncate">{j.script.title || "Başlıksız"} <span className="text-xs text-muted-foreground">· {new Date(j.createdAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}{j.output ? ` · ${Math.round(j.output.durationSec)} sn` : ""}{j.costUsd ? ` · ${usd(j.costUsd)}` : ""}</span></span>
            <Button type="button" size="sm" variant="ghost" onClick={() => onOpen(j)}>Aç</Button>
            {j.status === "done" && j.output && (() => {
              const on = publishedUrls.includes(j.output.url);
              return (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <button type="button" role="switch" aria-checked={on} disabled={busy === j.id} onClick={() => toggle(j, !on)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "bg-primary" : "bg-muted-foreground/30"}`}>
                    <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${on ? "left-[18px]" : "left-0.5"}`} />
                  </button>
                  <span className={on ? "text-foreground" : "text-muted-foreground"}>Sitede yayınla</span>
                </label>
              );
            })()}
            {j.status !== "queued" && j.status !== "rendering" && (
              <Button type="button" size="icon" variant="ghost" aria-label="Üretimi sil" onClick={async () => { const r = await deleteVideoJobAction(j.id); if (r.ok) onDeleted(); else toast.error(r.error ?? "Silinemedi"); }}><Trash2 className="size-4 text-muted-foreground" /></Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const publishedToast = (on: boolean, sites: number, affiliate = false) => affiliate
  ? (on
    ? (sites ? `Video ürüne eklendi ve ${sites} sitede güncellendi.` : "Video ürüne eklendi. Ürün bir sitede yayınlanınca birlikte gider.")
    : (sites ? `Video üründen çıkarıldı ve ${sites} sitede güncellendi.` : "Video üründen çıkarıldı."))
  : on
    ? (sites ? `Video yayına alındı; ${sites} sitede birkaç dakika içinde görünür.` : "Video ürüne eklendi. Ürün henüz bir sitede yayında değil.")
    : (sites ? `Video yayından çıkarıldı; ${sites} siteden birkaç dakika içinde kalkar.` : "Video üründen çıkarıldı.");

/**
 * Affiliate platform görselleri uyarısı. Amazon Ortaklık Programı ürün görsellerinin yalnız Amazon'un verdiği yollarla (PA-API /
 * SiteStripe) ve değiştirilmeden gösterilmesine izin verir; indirip videoya kurgulamak sözleşmeyi ihlal edebilir. Etsy/eBay
 * görselleri de satıcının/platformun içeriğidir.
 */
function AffiliateImageNotice({ kind, platform }: { kind: "amazon" | "etsy" | "ebay"; platform: string }) {
  return (
    <Warn>
      {kind === "amazon"
        ? <>Amazon Ortaklık Programı ürün görsellerinin yalnız Amazon&apos;un sağladığı yollarla (Product Advertising API / SiteStripe) ve <b>değiştirilmeden</b> kullanılmasına izin verir. Bu görselleri indirip videoya kurgulamak (yakınlaştırma, kırpma, altyazı) sözleşmeyi ihlal edebilir ve hesabın kapatılmasına yol açabilir. Mümkünse <b>stok video</b> ya da <b>AI sahne görseli</b> kullanın, ürün görseli sahnelerini senaryoda değiştirin; kendi çektiğiniz görüntü en güvenlisidir.</>
        : <>Bu görseller {platform} satıcısının içeriğidir; videoda kullanmadan önce kullanım hakkınız olduğundan emin olun. Mümkünse <b>stok video</b> ya da <b>AI sahne görseli</b> kullanın.</>}
    </Warn>
  );
}

/** Görünüm ve teknik ayarlar (senaryoyu etkilemez). Ayarlar adımında ve senaryo adımında aynı bileşen. */
function LookSettings({ opts, setOpts, bare }: { opts: ProductVideoOptions; setOpts: React.Dispatch<React.SetStateAction<ProductVideoOptions>>; bare?: boolean }) {
  const look = normalizeLook(opts.look);
  const set = (patch: Partial<VideoLook>) => setOpts((o) => ({ ...o, look: { ...normalizeLook(o.look), ...patch } }));
  const yesNo = [{ value: "1", label: "Açık" }, { value: "0", label: "Kapalı" }];
  const body = (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <Field label="Ekrandaki yazılar">
        <Segmented value={!opts.captions && !look.headings && !look.titleCard ? "none" : opts.captions ? "all" : "titles"} onChange={(v) => {
          const all = v === "all", none = v === "none";
          setOpts((o) => ({ ...o, captions: all, look: { ...normalizeLook(o.look), headings: !none, titleCard: !none } }));
        }} items={[{ value: "all", label: "Altyazı + başlıklar" }, { value: "titles", label: "Yalnız başlıklar" }, { value: "none", label: "Yazısız" }]} />
        <p className="mt-1 text-xs text-muted-foreground">Sosyal medyada videoların çoğu sessiz izlenir; altyazı önerilir. Başlıkları ayrıca aşağıdan açıp kapatabilirsiniz.</p>
      </Field>
      <Field label="Altyazı görünümü">
        <div className={`space-y-2 ${opts.captions ? "" : "pointer-events-none opacity-50"}`} aria-disabled={!opts.captions}>
          <Segmented value={look.captionSize} onChange={(v) => set({ captionSize: v as VideoLook["captionSize"] })} items={[{ value: "s", label: "Küçük" }, { value: "m", label: "Orta" }, { value: "l", label: "Büyük" }]} />
          <Segmented value={look.captionStyle} onChange={(v) => set({ captionStyle: v as VideoLook["captionStyle"] })} items={[{ value: "box", label: "Koyu kutu" }, { value: "outline", label: "Konturlu yazı" }]} />
          <Segmented value={look.captionPos} onChange={(v) => set({ captionPos: v as VideoLook["captionPos"] })} items={[{ value: "bottom", label: "Altta" }, { value: "top", label: "Üstte" }]} />
        </div>
      </Field>
      <Field label="Açılış başlığı">
        <Segmented value={look.titleCard ? "1" : "0"} onChange={(v) => set({ titleCard: v === "1" })} items={yesNo} />
      </Field>
      <Field label="Sahne başlıkları">
        <Segmented value={look.headings ? "1" : "0"} onChange={(v) => set({ headings: v === "1" })} items={yesNo} />
      </Field>
      <Field label="Fotoğraflarda hareket">
        <Segmented value={look.motion ? "1" : "0"} onChange={(v) => set({ motion: v === "1" })} items={[{ value: "1", label: "Yavaş yakınlaşma / kayma" }, { value: "0", label: "Sabit" }]} />
      </Field>
      <Field label="Sahne geçişi">
        <Segmented value={look.transition} onChange={(v) => set({ transition: v as VideoLook["transition"] })} items={[{ value: "fade", label: "Kısa kararma" }, { value: "cut", label: "Doğrudan" }]} />
      </Field>
      <Field label="Anlatım hızı">
        <Segmented value={String(look.speechRate)} onChange={(v) => set({ speechRate: Number(v) })} items={SPEECH_RATES.map((r) => ({ value: String(r), label: r === 1 ? "Normal" : `${r.toFixed(1).replace(".", ",")}×` }))} />
      </Field>
      <Field label="Çözünürlük">
        <Segmented value={look.quality} onChange={(v) => set({ quality: v as VideoLook["quality"] })} items={[{ value: "1080p", label: "1080p (Full HD)" }, { value: "720p", label: "720p (daha hızlı, küçük dosya)" }]} />
      </Field>
    </div>
  );
  if (bare) return body;
  return (
    <fieldset className="rounded-lg border p-3">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-medium"><Settings2 className="size-4" /> Görünüm ve teknik ayarlar</legend>
      {body}
    </fieldset>
  );
}
