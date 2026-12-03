"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, Check, Loader2, Sparkles, Wand2, FileText, Package, Plus, Trash2, GripVertical,
  Image as ImageIcon, Globe, Rocket, X, ZoomIn,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { RichEditor } from "@/components/ui/RichEditor";
import { cn } from "@/lib/utils";
import { excerptFromHtml, insertImagesIntoContent, slugify } from "@/lib/blog/pure";
import { applyProductCard } from "@/lib/blog/productCard";
import {
  listWpCategories, listWpTags, getBlogSeoPlugin, saveWpPost, getWpPost, suggestTopic,
  generateStoryAction, generateBlogTitles, generateBlogOutline, generateBlogSeo, generateBlogContent, generateGeoQuestionsAction,
  getIndexNowInfo, saveIndexNowKey, submitIndexNow, generateContentImages, getAiReadiness,
  type WpTerm, type OutlineItem,
} from "../../blogActions";
import { listChannelProductLinks } from "../../blogPlanActions";
import { ImagePicker, type UploadedImage } from "../ImagePicker";
import {
  EMPTY_DRAFT, LANGUAGES, TONES, PERSONS, LENGTHS, HEADING_LEVELS, draftSettings,
  type WizardDraft, type ContentImage,
} from "./types";

const inp = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const STEPS = [
  { n: 1, title: "Konsept", sub: "İçerik Türü" }, { n: 2, title: "Ayarlar", sub: "Yapı & Ton" },
  { n: 3, title: "Yapı", sub: "Başlık & Outline" }, { n: 4, title: "Meta & SEO", sub: "" },
  { n: 5, title: "GEO", sub: "AI Aramaları" }, { n: 6, title: "Görsel", sub: "& Zenginleştirme" },
  { n: 7, title: "Yayınla", sub: "Özet & Onay" },
];
const LAST_STEP = 7;

export function ContentWizard({ channelId, postId }: { channelId: string; postId?: number }) {
  const router = useRouter();
  const storageKey = `blogWizardDraft:${channelId}`;
  const [d, setD] = React.useState<WizardDraft>(EMPTY_DRAFT);
  const set = <K extends keyof WizardDraft>(k: K, v: WizardDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const [editId, setEditId] = React.useState<number | undefined>(postId);
  const [step, setStep] = React.useState(1);
  const [mode, setMode] = React.useState<"wizard" | "review">("wizard");
  const loaded = React.useRef(false);

  // Yeni içerik: taslağı sessionStorage'dan geri yükle (remount/HMR/sekme geçişinde kayıp olmasın).
  React.useEffect(() => {
    if (postId) { loaded.current = true; return; }
    try { const s = sessionStorage.getItem(storageKey); if (s) { const j = JSON.parse(s); if (j?.d) setD({ ...EMPTY_DRAFT, ...j.d }); if (j?.step) setStep(j.step); } } catch { /* yok */ }
    // SEO > Sıralama Takibi / AI Görünürlük'ten gelen ön dolgu (ürünün gerçek aramaları): yeni, temiz taslak olarak açılır.
    try {
      const raw = sessionStorage.getItem("blog-compose:prefill");
      if (raw) {
        sessionStorage.removeItem("blog-compose:prefill");
        const b = JSON.parse(raw) as { channelId?: string; productName?: string; productUrl?: string; topic?: string; focusKeyword?: string; keywords?: string[]; questions?: string[] };
        if (b.channelId === channelId && b.topic) {
          const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
          const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 10) : []);
          const product = !!str(b.productName, 300);
          setD({
            ...EMPTY_DRAFT,
            contentType: product ? "product" : "blog",
            productName: str(b.productName, 300), productUrl: str(b.productUrl, 1000),
            topic: str(b.topic, 1500), focusKeyword: str(b.focusKeyword, 120), keywords: list(b.keywords),
            geo: { ...EMPTY_DRAFT.geo, targetQuestions: list(b.questions).join("\n") },
            ...(product && b.productUrl ? { internalLinkEnabled: true, internalName: str(b.productName, 300), internalUrl: str(b.productUrl, 1000) } : {}),
          });
          setStep(1);
          toast.success("Konu ve anahtar kelimeler Google'daki gerçek aramalardan dolduruldu; adımları kontrol ederek ilerleyin.");
        }
      }
    } catch { /* bozuk kayıt: yok say */ }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Değiştikçe kaydet.
  React.useEffect(() => {
    if (!loaded.current || postId) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ d, step })); } catch { /* kota/yok */ }
  }, [d, step, postId, storageKey]);
  const [busy, setBusy] = React.useState("");
  const [cats, setCats] = React.useState<WpTerm[]>([]);
  const [tags, setTags] = React.useState<WpTerm[]>([]);
  const [products, setProducts] = React.useState<{ id: string; name: string; url: string; image: string | null }[]>([]);
  const [seoPlugin, setSeoPlugin] = React.useState<"rankmath" | "seopress" | "pivomart" | null>(null);
  const [indexKey, setIndexKey] = React.useState<string | null>(null);
  const [picker, setPicker] = React.useState<null | "featured" | "content">(null);
  const [lightbox, setLightbox] = React.useState<string | null>(null);
  const [aiReady, setAiReady] = React.useState(true); // Gemini anahtarı tanımlı mı
  const reviewForm = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    listWpCategories(channelId).then((r) => { if (r.ok) setCats(r.items ?? []); });
    listWpTags(channelId).then((r) => { if (r.ok) setTags(r.items ?? []); });
    listChannelProductLinks(channelId).then((r) => { if (r.ok) setProducts(r.items ?? []); });
    getBlogSeoPlugin(channelId).then((r) => setSeoPlugin(r.plugin));
    getIndexNowInfo(channelId).then((r) => setIndexKey(r.key));
    getAiReadiness().then((r) => setAiReady(r.geminiConfigured));
    // Mevcut yazıyı düzenle → doğrudan HTML editör önizlemesine yükle.
    if (postId) getWpPost(channelId, postId).then((r) => {
      if (r.ok && r.item) {
        setD((p) => ({ ...p, title: r.item!.title, content: r.item!.content, seoTitle: r.item!.seoTitle, seoDescription: r.item!.seoDescription, focusKeyword: r.item!.focusKeyword, categoryIds: r.item!.categoryIds, tagIds: r.item!.tagIds, featuredMediaId: r.item!.featuredMediaId, featuredUrl: r.item!.featuredImageUrl, publishMode: r.item!.status === "publish" ? "publish" : "draft" }));
        setMode("review");
      } else toast.error(r.error ?? "Yazı alınamadı");
    });
  }, [channelId, postId]);

  const back = () => { try { sessionStorage.removeItem(storageKey); } catch { /* yok */ } router.push(`/channels/${channelId}?tab=blog`); };
  // Önizlemeden geri dönerken HTML editör düzenlemelerini taslağa yaz (kaybolmasın).
  const backFromReview = () => { if (reviewForm.current) { const c = String(new FormData(reviewForm.current).get("content") ?? ""); if (c) set("content", c); } setMode("wizard"); };

  // ————— AI adımları —————
  const suggest = async () => {
    if (d.contentType === "product" && !d.productName) return toast.error("Önce tanıtılacak ürünü seçin.");
    setBusy("suggest");
    const r = await suggestTopic(channelId, d.contentType, d.productName || undefined, d.language);
    setBusy("");
    if (r.ok && r.topic) { setD((p) => ({ ...p, topic: r.topic!, titles: r.titles ?? [] })); toast.success(r.titles?.length ? "Konu + başlıklar hazır (3. adımda seçebilirsiniz)" : "Konu önerildi"); }
    else toast.error(r.error ?? "Konu önerilemedi");
  };
  // Başlık seçilince outline VE Meta/SEO'yu paralel üret (ekstra tık/istek gerekmez).
  const pickTitle = async (title: string) => {
    setD((p) => ({ ...p, title })); // öneriler kaybolmasın; başka başlığa geçilebilsin
    setBusy("outline");
    const [ro, rs] = await Promise.all([
      generateBlogOutline(d.topic, title, draftSettings(d), d.productName || undefined, d.story || undefined),
      generateBlogSeo(channelId, title, draftSettings(d), d.topic),
    ]);
    setBusy("");
    setD((p) => ({ ...p,
      outline: ro.ok ? (ro.outline ?? p.outline) : p.outline,
      ...(rs.ok && rs.seo ? { seoTitle: rs.seo.seoTitle, seoDescription: rs.seo.seoDescription, focusKeyword: rs.seo.focusKeyword, keywords: rs.seo.keywords, slug: p.slug || slugify(title) } : {}),
    }));
    if (!ro.ok) toast.error(ro.error ?? "Outline üretilemedi");
    else toast.success("Outline ve SEO hazırlandı");
  };
  // GEO hedeflenen sorular — AI ile doldur.
  const fillGeoQuestions = async () => {
    if (!d.title.trim() && !d.topic.trim()) return toast.error("Önce başlık/konu girin.");
    setBusy("geo");
    const r = await generateGeoQuestionsAction(d.title, d.topic, d.outline, draftSettings(d));
    setBusy("");
    if (r.ok && r.questions) set("geo", { ...d.geo, targetQuestions: r.questions.join("\n") });
    else toast.error(r.error ?? "Sorular üretilemedi");
  };
  const genTitles = async () => { setBusy("titles"); const r = await generateBlogTitles(channelId, d.topic, draftSettings(d), d.productName, d.story || undefined); setBusy(""); if (r.ok) set("titles", r.titles ?? []); else toast.error(r.error ?? "Hata"); };
  const genOutline = async () => { if (!d.title.trim()) return toast.error("Önce başlık girin/seçin."); setBusy("outline"); const r = await generateBlogOutline(d.topic, d.title, draftSettings(d), d.productName, d.story || undefined); setBusy(""); if (r.ok) set("outline", r.outline ?? []); else toast.error(r.error ?? "Hata"); };
  const genSeo = async () => {
    if (!d.title.trim()) return toast.error("Önce başlık girin.");
    setBusy("seo");
    const r = await generateBlogSeo(channelId, d.title, draftSettings(d), d.topic);
    setBusy("");
    if (r.ok && r.seo) setD((p) => ({ ...p, seoTitle: r.seo!.seoTitle, seoDescription: r.seo!.seoDescription, focusKeyword: r.seo!.focusKeyword, keywords: r.seo!.keywords, slug: p.slug || slugify(p.title || r.seo!.seoTitle) }));
    else toast.error(r.error ?? "Hata");
  };

  // ————— Görsel —————
  const genContentImages = async () => {
    if (!aiReady) return toast.error("Gemini API anahtarı gerekli (Araçlar → Entegrasyonlar).");
    if (!d.topic.trim() && !d.title.trim()) return toast.error("Önce konu/başlık girin.");
    setBusy("images");
    const ref = products.find((p) => p.id === d.productId)?.image ?? undefined;
    const r = await generateContentImages(channelId, d.topic, d.title, 3, ref);
    setBusy("");
    if (r.ok && r.images) { setD((p) => ({ ...p, contentImages: [...p.contentImages, ...r.images!.map((im) => ({ mediaId: im.mediaId, url: im.sourceUrl, alt: im.alt, heading: null }))] })); toast.success(`${r.images.length} görsel üretildi`); }
    else toast.error(r.error ?? "Görsel üretilemedi");
  };
  const onUploaded = (img: UploadedImage) => {
    if (picker === "featured") { setD((p) => ({ ...p, featuredMediaId: img.mediaId, featuredUrl: img.sourceUrl })); toast.success("Öne çıkan görsel eklendi"); }
    else { setD((p) => ({ ...p, contentImages: [...p.contentImages, { mediaId: img.mediaId, url: img.sourceUrl, alt: img.alt, heading: null }] })); toast.success("İçerik görseli eklendi"); }
  };

  // ————— Üret → önizleme —————
  const generate = async () => {
    if (!aiReady) return toast.error("Gemini API anahtarı gerekli (Araçlar → Entegrasyonlar).");
    if (!d.title.trim()) return toast.error("Başlık gerekli (3. adım).");
    setBusy("generate");
    const internal = d.internalLinkEnabled && d.internalName ? { name: d.internalName, url: d.internalUrl } : undefined;
    const r = await generateBlogContent(d.topic, d.title, d.outline, draftSettings(d), { productName: d.productName || undefined, productUrl: d.productUrl || undefined, internalLink: internal, keyword: d.focusKeyword || undefined, story: d.story || undefined });
    setBusy("");
    if (!r.ok || !r.html) return toast.error(r.error ?? "İçerik üretilemedi");
    const placements = d.contentImages.map((c) => ({ heading: c.heading, url: c.url, alt: c.alt }));
    set("content", insertImagesIntoContent(r.html, placements));
    setMode("review");
  };

  // ————— Yayınla —————
  const publish = async () => {
    let content = reviewForm.current ? String(new FormData(reviewForm.current).get("content") ?? d.content) : d.content;
    // Editör (TipTap) kartı tutamaz → yayında eklenir: AI'ın öneri kutusu ürünün ana görselli, düğmeli kartına döner.
    if (d.productName && d.productUrl && !content.includes("pm-blog-product")) content = applyProductCard(content, { name: d.productName, url: d.productUrl, image: products.find((p) => p.id === d.productId)?.image ?? null });
    const status = d.publishMode === "publish" ? "publish" : d.publishMode === "schedule" ? "future" : "draft";
    if (d.publishMode === "schedule" && !d.scheduleAt) return toast.error("Planlama için tarih seçin.");
    setBusy("publish");
    const attach = [d.featuredMediaId, ...d.contentImages.map((c) => c.mediaId)].filter(Boolean);
    const r = await saveWpPost(channelId, {
      id: editId, title: d.title, content, excerpt: excerptFromHtml(content), status, slug: d.slug || undefined,
      date: d.publishMode === "schedule" ? new Date(d.scheduleAt).toISOString() : undefined,
      categoryIds: d.categoryIds, tagIds: d.tagIds, featuredMediaId: d.featuredMediaId || 0, attachMediaIds: attach,
      seoTitle: d.seoTitle, seoDescription: d.seoDescription, focusKeyword: d.focusKeyword,
    });
    if (!r.ok) { setBusy(""); return toast.error(r.error ?? "Yayınlanamadı"); }
    if (d.indexNow && d.publishMode === "publish" && r.link) { const ix = await submitIndexNow(channelId, [r.link]); if (!ix.ok) toast.warning("IndexNow: " + (ix.error ?? "bildirilemedi")); }
    setBusy("");
    toast.success(d.publishMode === "publish" ? "Yayınlandı" : d.publishMode === "schedule" ? "Planlandı" : "Taslak kaydedildi");
    back();
  };

  // ————— Adım geçişi —————
  const canNext = () => {
    if (step === 1 && !d.topic.trim()) return false;
    if (step === 3 && !d.title.trim()) return false;
    return true;
  };
  const next = async () => {
    if (!canNext()) { toast.error(step === 1 ? "Konu girin." : "Başlık girin/seçin."); return; }
    // Konsept→Ayarlar: ürün tanıtımda hikâyeyi hazırla
    if (step === 1 && d.contentType === "product" && d.productName && !d.story) {
      setBusy("story"); const r = await generateStoryAction(d.productName, d.topic, draftSettings(d)); setBusy("");
      if (r.ok) set("story", r.story ?? "");
    }
    setStep((s) => Math.min(LAST_STEP, s + 1));
  };

  if (mode === "review") return <ReviewStep d={d} set={set} cats={cats} tags={tags} reviewForm={reviewForm} busy={busy} onBack={backFromReview} onPublish={publish} />;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={back}><ArrowLeft className="size-4" /> Yazılara Dön</Button>
        <span className="text-lg font-semibold">Yeni İçerik Oluştur</span>
        <div className="ml-auto flex gap-2">
          {step > 1 && <Button type="button" variant="outline" size="sm" onClick={() => setStep((s) => s - 1)}>Geri</Button>}
          {step < LAST_STEP ? <Button type="button" size="sm" onClick={next} disabled={!!busy}>{busy === "story" ? <Loader2 className="size-4 animate-spin" /> : null} Devam Et <ArrowRight className="size-4" /></Button>
            : <Button type="button" size="sm" onClick={generate} disabled={busy === "generate" || !aiReady} title={!aiReady ? "Gemini API anahtarı gerekli (Entegrasyonlar)" : undefined}>{busy === "generate" ? <><Loader2 className="size-4 animate-spin" /> Üretiliyor…</> : <><Wand2 className="size-4" /> İçeriği Oluştur</>}</Button>}
        </div>
      </div>

      {!aiReady && (
        <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-700">
          AI içerik ve görsel üretimi için <strong>Gemini API anahtarı</strong> gerekli. <a href="/tools/ai" className="underline">Araçlar → Entegrasyonlar</a>&apos;dan tanımlayın; aksi halde &quot;İçeriği Oluştur&quot; ve görsel üretimi çalışmaz.
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-[190px_1fr]">
        {/* Stepper */}
        <ol className="space-y-1">
          {STEPS.map((st) => {
            const active = st.n === step, done = st.n < step;
            return (
              <li key={st.n}>
                <button type="button" onClick={() => st.n < step && setStep(st.n)} disabled={st.n > step}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left", active && "bg-muted", st.n > step && "opacity-50")}>
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold", done ? "bg-emerald-500 text-white" : active ? "bg-primary text-primary-foreground" : "border")}>{done ? <Check className="size-4" /> : st.n}</span>
                  <span><span className={cn("block text-sm font-medium", active && "text-primary")}>{st.title}</span>{st.sub && <span className="block text-xs text-muted-foreground">{st.sub}</span>}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Adım içeriği */}
        <div className="rounded-xl border p-5">
          {step === 1 && <Step1 d={d} set={set} products={products} busy={busy} onSuggest={suggest} />}
          {step === 2 && <Step2 d={d} set={set} />}
          {step === 3 && <Step3 d={d} set={set} busy={busy} genTitles={genTitles} genOutline={genOutline} onPickTitle={pickTitle} />}
          {step === 4 && <Step4 d={d} set={set} busy={busy} genSeo={genSeo} />}
          {step === 5 && <StepGeo d={d} set={set} busy={busy} onFillQuestions={fillGeoQuestions} />}
          {step === 6 && <Step5 d={d} set={set} openPicker={setPicker} onPreview={setLightbox} onGenImages={genContentImages} busy={busy} />}
          {step === 7 && <Step6 d={d} set={set} cats={cats} tags={tags} products={products} seoPlugin={seoPlugin} indexKey={indexKey} onSaveKey={async () => { const r = await saveIndexNowKey(channelId); if (r.ok) { setIndexKey(r.key ?? null); toast.success("IndexNow anahtarı üretildi"); } }} />}
        </div>
      </div>

      <ImagePicker open={picker !== null} onClose={() => setPicker(null)} onUploaded={onUploaded} channelId={channelId} defaultQuery={d.topic || d.title} referenceImageUrl={products.find((p) => p.id === d.productId)?.image ?? undefined} />
      {lightbox && <Lightbox url={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}

// ————————————————————————————————————— Adımlar —————————————————————————————————————
type SetFn = <K extends keyof WizardDraft>(k: K, v: WizardDraft[K]) => void;

function Step1({ d, set, products, busy, onSuggest }: { d: WizardDraft; set: SetFn; products: { id: string; name: string; url: string; image: string | null }[]; busy: string; onSuggest: () => void }) {
  const pick = (id: string) => { const p = products.find((x) => x.id === id); set("productId", id); if (p) { set("productName", p.name); set("productUrl", p.url); } };
  return (
    <div className="space-y-5">
      <SectionTitle icon={<FileText className="size-4 text-primary" />}>İçerik Türü</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card active={d.contentType === "blog"} onClick={() => set("contentType", "blog")} icon={<FileText className="size-5" />} title="Blog Yazısı" desc="Standart, bilgilendirici blog yazısı." />
        <Card active={d.contentType === "product"} onClick={() => set("contentType", "product")} icon={<Package className="size-5" />} title="Ürün Tanıtım Yazısı" desc="Seçilen ürüne dair bir hikâye kurulur, o hikâyeyle ürün tanıtılır." />
      </div>
      {d.contentType === "product" && (
        <div className="space-y-1.5">
          <Label>Tanıtılacak Ürün</Label>
          <SearchSelect value={d.productId} onChange={pick} options={products.map((p) => ({ value: p.id, label: p.name }))} placeholder="Ürün seç…" allLabel="— Ürün yok —" />
        </div>
      )}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label>Konu</Label>
          <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={onSuggest}>{busy === "suggest" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Öner</Button>
        </div>
        <textarea className={inp + " min-h-16 py-2"} value={d.topic} onChange={(e) => set("topic", e.target.value)} placeholder="Örn: Kışın pencere/kapı yalıtımı, ısı kaçağını önleme" />
        <p className="text-xs text-muted-foreground">{d.contentType === "product" ? "Öneri, seçili ürüne göre üretilir." : "Öneri, sitedeki yayınlanmış yazılar ve ürünlere göre (tekrarsız) üretilir."}</p>
      </div>
    </div>
  );
}

function Step2({ d, set }: { d: WizardDraft; set: SetFn }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-1.5">
        <SectionTitle icon={<Globe className="size-4 text-blue-500" />}>İçerik Dili</SectionTitle>
        <select className={inp} value={d.language} onChange={(e) => set("language", e.target.value)}>{LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}</select>
        <SectionTitle icon={<Sparkles className="size-4 text-purple-500" />}>Yazım Tonu</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {TONES.map((t) => <button key={t.key} type="button" onClick={() => set("tone", t.key)} className={cn("rounded-lg border px-3 py-2 text-sm", d.tone === t.key ? "border-primary bg-primary/10 text-primary font-medium" : "hover:bg-muted")}>{t.label}</button>)}
        </div>
        <SectionTitle icon={<Sparkles className="size-4 text-emerald-500" />}>Anlatım Dili</SectionTitle>
        <div className="space-y-2">
          {PERSONS.map((p) => <button key={p.key} type="button" onClick={() => set("person", p.key)} className={cn("flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm", d.person === p.key ? "border-emerald-500 bg-emerald-500/10" : "hover:bg-muted")}><span className={cn(d.person === p.key && "font-medium text-emerald-700")}>{p.label}</span><span className="text-xs text-muted-foreground">{p.desc}</span></button>)}
        </div>
      </div>
      <div className="space-y-1.5">
        <SectionTitle icon={<FileText className="size-4 text-orange-500" />}>İçerik Uzunluğu</SectionTitle>
        <div className="space-y-2">
          {LENGTHS.map((l) => <button key={l.key} type="button" onClick={() => set("lengthKey", l.key)} className={cn("flex w-full items-center justify-between rounded-lg border px-3 py-2.5", d.lengthKey === l.key ? "border-orange-400 bg-orange-400/10" : "hover:bg-muted")}><span className="text-left"><span className={cn("block text-sm font-medium", d.lengthKey === l.key && "text-orange-600")}>{l.label}</span><span className="block text-xs text-muted-foreground">{l.words}</span></span><span className="rounded border px-2 py-0.5 text-xs">{l.h2}</span></button>)}
        </div>
        <label className="mt-2 flex items-center justify-between rounded-lg border p-3">
          <span><span className="block text-sm font-medium">H3 Başlıkları Kullan</span><span className="block text-xs text-muted-foreground">Daha detaylı hiyerarşi için H3 eklenir.</span></span>
          <Switch checked={d.useH3} onCheckedChange={(v) => set("useH3", v)} />
        </label>
        <label className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 p-3">
          <span><span className="block text-sm font-medium">AI Humanizer</span><span className="block text-xs text-muted-foreground">İnsan yazımı gibi; yapay/kalıp AI dilinden kaçınır, dedektörleri geçmeyi hedefler.</span></span>
          <Switch checked={d.humanize} onCheckedChange={(v) => set("humanize", v)} />
        </label>
      </div>
    </div>
  );
}

const lvlNum = (l: string) => Number(l.slice(1));
function Step3({ d, set, busy, genTitles, genOutline, onPickTitle }: { d: WizardDraft; set: SetFn; busy: string; genTitles: () => void; genOutline: () => void; onPickTitle: (t: string) => void }) {
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [overIndex, setOverIndex] = React.useState<number | null>(null);
  const out = d.outline;
  const upd = (i: number, patch: Partial<OutlineItem>) => set("outline", out.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const del = (i: number) => set("outline", out.filter((_, j) => j !== i));

  // Bir satırın "ebeveyni" = kendinden önce gelen, seviyesi daha sığ (küçük) ilk satır.
  const parentLevel = (i: number) => { for (let j = i - 1; j >= 0; j--) if (lvlNum(out[j].level) < lvlNum(out[i].level)) return lvlNum(out[j].level); return 1; };
  // Seviye seçimi: ebeveynden derin olmalı (H2→H3-H6, H3→H4-H6…). Kök satırlar H2'den başlar.
  const selectLevels = (i: number): OutlineItem["level"][] => { const min = Math.max(2, parentLevel(i) + 1); return HEADING_LEVELS.filter((l) => lvlNum(l) >= min); };
  const childLevels = (i: number): OutlineItem["level"][] => HEADING_LEVELS.filter((l) => lvlNum(l) > lvlNum(out[i].level));
  // Alt bölümü, bu satırın alt ağacının hemen sonrasına ekle.
  const addChild = (i: number, level: OutlineItem["level"]) => {
    let j = i + 1; while (j < out.length && lvlNum(out[j].level) > lvlNum(out[i].level)) j++;
    const n = [...out]; n.splice(j, 0, { level, heading: "Yeni Alt Bölüm" }); set("outline", n);
  };
  const reorder = (from: number, to: number) => { if (from === to) return; const n = [...out]; const [it] = n.splice(from, 1); n.splice(to, 0, it); set("outline", n); };

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-muted/40 p-3">
        <div className="mb-1 flex items-center justify-between"><Label>Başlık</Label><Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genTitles}>{busy === "titles" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Başlık Öner</Button></div>
        <Input value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="Yazı başlığı" />
        {d.titles.length > 0 && <div className="mt-2 space-y-1">
          <p className="text-xs text-muted-foreground">Başlık seçin — outline + SEO otomatik oluşturulur (başka birine tıklayarak değiştirebilirsiniz):</p>
          {[...d.titles].sort((a, b) => b.score - a.score).map((t, i) => (
            <button key={i} type="button" disabled={!!busy} onClick={() => onPickTitle(t.title)} className={cn("flex w-full items-center gap-2 rounded border bg-background px-2 py-1.5 text-left text-sm hover:border-primary/50 disabled:opacity-60", d.title === t.title && "border-primary bg-primary/5 ring-1 ring-primary")}>
              <span className={cn("flex h-6 w-9 shrink-0 items-center justify-center rounded text-xs font-semibold", t.score >= 80 ? "bg-emerald-500/15 text-emerald-600" : t.score >= 60 ? "bg-amber-500/15 text-amber-600" : "bg-muted text-muted-foreground")} title="SEO + tıklanabilirlik puanı">{t.score}</span>
              <span className="flex-1">{t.title}</span>
            </button>
          ))}
        </div>}
      </div>
      <div className="flex items-center justify-between">
        <SectionTitle icon={<FileText className="size-4 text-primary" />}>İçerik Taslağı (Outline)</SectionTitle>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => set("outline", [...out, { level: "h2", heading: "Yeni Bölüm" }])}><Plus className="size-4" /> Bölüm Ekle</Button>
          <Button type="button" size="sm" disabled={!!busy} onClick={genOutline}>{busy === "outline" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Yeniden Oluştur</Button>
        </div>
      </div>
      {out.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Outline yok. &quot;Yeniden Oluştur&quot; veya &quot;Bölüm Ekle&quot;.</p>
        : <div className="space-y-1.5">{out.map((o, i) => {
          const kids = childLevels(i);
          return (
            <div key={i} style={{ marginLeft: (lvlNum(o.level) - 2) * 24 }}
              onDragOver={(e) => { e.preventDefault(); if (overIndex !== i) setOverIndex(i); }}
              onDrop={() => { if (dragIndex !== null) reorder(dragIndex, i); setDragIndex(null); setOverIndex(null); }}
              className={cn("flex items-center gap-2 rounded-lg border p-2", overIndex === i && dragIndex !== null && "border-primary bg-primary/5", dragIndex === i && "opacity-50")}>
              <button type="button" draggable onDragStart={() => setDragIndex(i)} onDragEnd={() => { setDragIndex(null); setOverIndex(null); }} className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing" title="Sürükle"><GripVertical className="size-4" /></button>
              <select className={inp} style={{ maxWidth: 72 }} value={o.level} onChange={(e) => upd(i, { level: e.target.value as OutlineItem["level"] })}>{selectLevels(i).map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}</select>
              <Input value={o.heading} onChange={(e) => upd(i, { heading: e.target.value })} placeholder="Başlık" />
              <select className={inp} style={{ maxWidth: 84 }} value="" disabled={kids.length === 0} title="Alt bölüm ekle"
                onChange={(e) => { if (e.target.value) addChild(i, e.target.value as OutlineItem["level"]); }}>
                <option value="">+ Alt</option>
                {kids.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
              </select>
              <button type="button" className="text-destructive" onClick={() => del(i)}><Trash2 className="size-4" /></button>
            </div>
          );
        })}</div>}
    </div>
  );
}

function Step4({ d, set, busy, genSeo }: { d: WizardDraft; set: SetFn; busy: string; genSeo: () => void }) {
  const slug = d.slug || slugify(d.title) || "yazi-adresi";
  const desc = d.seoDescription || "Meta açıklaması buraya gelecek; Google arama sonucunda bu metin görünür.";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><SectionTitle icon={<Sparkles className="size-4 text-primary" />}>Meta & SEO</SectionTitle><Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genSeo}>{busy === "seo" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Doldur</Button></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Meta Başlık</Label><textarea className={inp + " min-h-16 py-2"} value={d.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} maxLength={70} placeholder={d.title || "Arama sonucunda görünecek başlık"} /><p className={cn("text-xs", d.seoTitle.length > 60 ? "text-amber-600" : "text-muted-foreground")}>{d.seoTitle.length}/60 karakter</p></div>
          <div className="space-y-1.5"><Label>Meta Açıklaması</Label><textarea className={inp + " min-h-24 py-2"} value={d.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} maxLength={170} placeholder="Arama sonuçlarında gösterilecek açıklama (maks. 160)" /><p className={cn("text-xs", d.seoDescription.length > 160 ? "text-amber-600" : "text-muted-foreground")}>{d.seoDescription.length}/160 karakter</p></div>
        </div>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Odak Anahtar Kelime <span className="font-normal text-muted-foreground">(opsiyonel — AI önerir)</span></Label>
            <Input value={d.focusKeyword} onChange={(e) => set("focusKeyword", e.target.value)} placeholder="Örn: pencere silikonu (boş bırakabilirsiniz)" />
            {d.keywords.length > 0 && <div className="flex flex-wrap gap-1.5">{d.keywords.map((k) => <button key={k} type="button" onClick={() => set("focusKeyword", k)} className={cn("rounded-full border px-2 py-0.5 text-xs", d.focusKeyword === k ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}>{k}</button>)}</div>}
            <p className="text-xs text-muted-foreground">Belirlediğiniz kelime SEO&apos;da öncelikli kullanılır. Zorunlu değil; &quot;AI ile Doldur&quot; öneri getirir.</p>
          </div>
          <div className="space-y-1.5"><Label>Permalink (slug)</Label>
            <div className="flex items-center gap-1 text-sm"><span className="text-muted-foreground">…/</span><Input value={d.slug} onChange={(e) => set("slug", slugify(e.target.value))} placeholder={slugify(d.title) || "url-slug"} /></div>
          </div>
        </div>
      </div>

      {/* Google'da nasıl görünür — canlı SERP önizleme */}
      <div className="rounded-xl border bg-muted/20 p-4">
        <SectionTitle icon={<Globe className="size-4 text-blue-500" />}>Google&apos;da Nasıl Görünür?</SectionTitle>
        <div className="mt-3 max-w-xl rounded-lg bg-white p-3 shadow-sm dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full border bg-muted text-[10px] font-bold text-muted-foreground">S</span>
            <div className="leading-tight">
              <p className="text-xs text-zinc-800 dark:text-zinc-200">Siteniz</p>
              <p className="text-xs text-zinc-500">siteniz.com &rsaquo; blog &rsaquo; {slug}</p>
            </div>
          </div>
          <p className="mt-1 truncate text-lg text-[#1a0dab] hover:underline dark:text-blue-400">{d.seoTitle || d.title || "Yazı başlığınız burada görünecek"}</p>
          <p className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{desc}</p>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Yukarıdaki alanları düzenledikçe önizleme anlık güncellenir.</p>
      </div>
    </div>
  );
}

function Step5({ d, set, openPicker, onPreview, onGenImages, busy }: { d: WizardDraft; set: SetFn; openPicker: (m: "featured" | "content") => void; onPreview: (url: string) => void; onGenImages: () => void; busy: string }) {
  const setImgHeading = (i: number, h: string) => set("contentImages", d.contentImages.map((c, j) => (j === i ? { ...c, heading: h || null } : c)));
  const removeImg = (i: number) => set("contentImages", d.contentImages.filter((_, j) => j !== i));
  const headings = d.outline.map((o) => o.heading);
  const en = <K extends keyof WizardDraft["enrich"]>(k: K, v: boolean) => set("enrich", { ...d.enrich, [k]: v });
  const imgsFor = (h: string | null) => d.contentImages.filter((c) => (c.heading ?? null) === h);
  const tail = imgsFor(null);
  const hasAny = d.featuredUrl || d.contentImages.length > 0;
  return (
    <div className="space-y-6"><div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <SectionTitle icon={<ImageIcon className="size-4 text-pink-500" />}>Görsel Medya</SectionTitle>
        <div className="space-y-2 rounded-lg border p-3">
          <Label>Öne Çıkan Görsel</Label>
          {d.featuredUrl ? <div className="flex items-center gap-3"><Thumb url={d.featuredUrl} className="h-16 w-24" onPreview={onPreview} /><Button type="button" variant="outline" size="sm" onClick={() => openPicker("featured")}>Değiştir</Button><button type="button" className="text-destructive" onClick={() => { set("featuredMediaId", 0); set("featuredUrl", null); }}><Trash2 className="size-4" /></button></div>
            : <Button type="button" variant="outline" size="sm" onClick={() => openPicker("featured")}><Plus className="size-4" /> Görsel Seç (AI/Stok/Yükle)</Button>}
        </div>
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><Label>İçerik Görselleri</Label><div className="flex gap-2"><Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={onGenImages}>{busy === "images" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile 3 Görsel</Button><Button type="button" variant="outline" size="sm" onClick={() => openPicker("content")}><Plus className="size-4" /> Görsel Ekle</Button></div></div>
          {d.contentImages.length === 0 ? <p className="text-xs text-muted-foreground">&quot;AI ile 3 Görsel&quot; konuyla ilgili tutarlı bir seri üretir; veya tek tek ekleyin. Hangi başlık altında görüneceğini seçebilirsiniz.</p>
            : d.contentImages.map((c, i) => (
              <div key={i} className="flex items-center gap-2 rounded border p-1.5">
                <Thumb url={c.url} alt={c.alt} className="size-10" onPreview={onPreview} />
                <select className={inp} value={c.heading ?? ""} onChange={(e) => setImgHeading(i, e.target.value)}><option value="">Sona ekle</option>{headings.map((h, j) => <option key={j} value={h}>{h}</option>)}</select>
                <button type="button" className="text-destructive" onClick={() => removeImg(i)}><Trash2 className="size-4" /></button>
              </div>
            ))}
        </div>
      </div>
      <div className="space-y-3">
        <SectionTitle icon={<FileText className="size-4 text-blue-500" />}>İçerik Zenginleştirme</SectionTitle>
        <Toggle label="Sıkça Sorulan Sorular (FAQ)" desc="Makale sonuna SSS bölümü ekler." checked={d.enrich.faq} onChange={(v) => en("faq", v)} />
        <Toggle label="Önemli Yerleri Kalınlaştır" desc="Anahtar kelimeleri vurgular." checked={d.enrich.boldKeywords} onChange={(v) => en("boldKeywords", v)} />
        <Toggle label="Sonuç Bölümü" desc="Özetleyici bir sonuç paragrafı ekler." checked={d.enrich.conclusion} onChange={(v) => en("conclusion", v)} />
      </div>
    </div>

    {/* Görsel yerleşim önizlemesi */}
    <div className="rounded-lg border p-4">
      <SectionTitle icon={<ImageIcon className="size-4 text-primary" />}>Görsel Yerleşim Önizlemesi</SectionTitle>
      {!hasAny ? <p className="mt-2 text-sm text-muted-foreground">Henüz görsel eklenmedi.</p> : (
        <div className="mt-3 space-y-2">
          {d.featuredUrl && (
            <div className="flex items-center gap-3 rounded-lg bg-muted/30 p-2">
              <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Öne çıkan</span>
              <Thumb url={d.featuredUrl} className="h-12 w-16" onPreview={onPreview} />
              <span className="text-xs text-muted-foreground">Yazının en üstünde görünür.</span>
            </div>
          )}
          {d.outline.length === 0
            ? <p className="text-xs text-muted-foreground">Başlık-altı yerleşim için 3. adımda outline oluşturun. Atanmamış görseller içeriğin sonuna eklenir.</p>
            : d.outline.map((o, i) => {
              const imgs = imgsFor(o.heading);
              const pad = ({ h2: 0, h3: 16, h4: 32, h5: 48, h6: 64 } as Record<string, number>)[o.level] ?? 0;
              return (
                <div key={i} style={{ marginLeft: pad }} className="border-l-2 pl-3">
                  <p className="text-sm font-medium"><span className="mr-1 text-xs text-muted-foreground">{o.level.toUpperCase()}</span>{o.heading}</p>
                  {imgs.length > 0 && <div className="mt-1 flex flex-wrap gap-2">{imgs.map((c, j) => <Thumb key={j} url={c.url} alt={c.alt} className="h-14 w-20" onPreview={onPreview} />)}</div>}
                </div>
              );
            })}
          {tail.length > 0 && (
            <div className="border-l-2 border-dashed pl-3">
              <p className="text-sm font-medium text-muted-foreground">İçerik sonu</p>
              <div className="mt-1 flex flex-wrap gap-2">{tail.map((c, j) => <Thumb key={j} url={c.url} alt={c.alt} className="h-14 w-20" onPreview={onPreview} />)}</div>
            </div>
          )}
        </div>
      )}
    </div>
    </div>
  );
}

function Step6({ d, set, cats, tags, products, seoPlugin, indexKey, onSaveKey }: {
  d: WizardDraft; set: SetFn; cats: WpTerm[]; tags: WpTerm[]; products: { id: string; name: string; url: string; image: string | null }[];
  seoPlugin: "rankmath" | "seopress" | "pivomart" | null; indexKey: string | null; onSaveKey: () => void;
}) {
  const pickInternal = (id: string) => { const p = products.find((x) => x.id === id); set("internalProductId", id); if (p) { set("internalName", p.name); set("internalUrl", p.url); } };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <SectionTitle icon={<Rocket className="size-4 text-emerald-500" />}>Yayın Ayarları</SectionTitle>
        <div className="space-y-1.5"><Label>Kategoriler</Label><MultiSelect name="wizCats" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={d.categoryIds.map(String)} placeholder="Kategori seç…" onChange={(vals) => set("categoryIds", vals.map(Number))} /></div>
        <div className="space-y-2 rounded-lg border p-3">
          <label className="flex items-center justify-between"><span className="text-sm font-medium">Site İçi Linkleme (backlink)</span><Switch checked={d.internalLinkEnabled} onCheckedChange={(v) => set("internalLinkEnabled", v)} /></label>
          {d.internalLinkEnabled && <div className="space-y-1.5"><p className="text-xs text-muted-foreground">İçerikte iç link verilecek yayınlanmış ürünü seçin (öne çıkarılan ürün hariç).</p><SearchSelect value={d.internalProductId} onChange={pickInternal} options={products.filter((p) => p.id !== d.productId).map((p) => ({ value: p.id, label: p.name }))} placeholder="Ürün seç…" allLabel="— Yok —" /></div>}
        </div>
        <div className="space-y-1.5">
          <Label>Yayın Durumu</Label>
          <div className="grid grid-cols-3 gap-2">
            {([["draft", "Taslak"], ["publish", "Hemen Yayınla"], ["schedule", "Planla"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => set("publishMode", k)} className={cn("rounded-lg border px-3 py-2 text-sm", d.publishMode === k ? "border-emerald-500 bg-emerald-500/10 font-medium text-emerald-700" : "hover:bg-muted")}>{l}</button>)}
          </div>
          {d.publishMode === "schedule" && <Input type="datetime-local" className="mt-2" value={d.scheduleAt} onChange={(e) => set("scheduleAt", e.target.value)} />}
        </div>
        <div className="space-y-2 rounded-lg border p-3">
          <label className="flex items-center justify-between"><span className="text-sm font-medium">Hızlı İndeksleme (IndexNow)</span><Switch checked={d.indexNow} onCheckedChange={(v) => set("indexNow", v)} /></label>
          {d.indexNow && (indexKey ? <p className="text-xs text-emerald-600">Anahtar hazır. Not: <code>{"<site>/" + indexKey + ".txt"}</code> dosyası sitede yayında olmalı.</p>
            : <div className="text-xs text-muted-foreground">Anahtar yok. <button type="button" className="text-primary underline" onClick={onSaveKey}>Anahtar üret</button></div>)}
        </div>
      </div>
      <div className="space-y-2 rounded-lg border bg-muted/20 p-4">
        <SectionTitle icon={<Check className="size-4 text-primary" />}>Özet ve Onay</SectionTitle>
        <Row k="İçerik Türü" v={d.contentType === "product" ? "Ürün Tanıtım Yazısı" : "Blog Yazısı"} />
        <Row k="Dil / Ton" v={`${d.language} · ${TONES.find((t) => t.key === d.tone)?.label}`} />
        <Row k="Uzunluk" v={LENGTHS.find((l) => l.key === d.lengthKey)?.label ?? ""} />
        <Row k="Başlık" v={d.title || "—"} strong />
        <Row k="Outline" v={`${d.outline.length} bölüm`} />
        <Row k="Anahtar Kelime" v={d.focusKeyword || "—"} />
        <Row k="Görseller" v={`${d.featuredUrl ? "1 öne çıkan" : "öne çıkan yok"} · ${d.contentImages.length} içerik`} />
        <Row k="SEO Eklentisi" v={seoPlugin ? (seoPlugin === "rankmath" ? "Rank Math" : seoPlugin === "pivomart" ? "Pivomart (dahili)" : "SEOPress") : "Yok"} />
        <p className="mt-2 rounded-md bg-blue-500/10 p-2 text-xs text-blue-700">&quot;İçeriği Oluştur&quot; ile AI özgün içeriği üretecek; önizleyip düzenleyebilir, sonra yayınlarsınız.</p>
      </div>
    </div>
  );
}

function ReviewStep({ d, set, cats, tags, reviewForm, busy, onBack, onPublish }: { d: WizardDraft; set: SetFn; cats: WpTerm[]; tags: WpTerm[]; reviewForm: React.RefObject<HTMLFormElement | null>; busy: string; onBack: () => void; onPublish: () => void }) {
  const [box, setBox] = React.useState<string | null>(null);
  const [openSettings, setOpenSettings] = React.useState(false);
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4" /> Ayarlara Dön</Button>
        <span className="text-lg font-semibold">Önizle & Düzenle</span>
        <div className="ml-auto flex items-center gap-2">
          <select className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={d.publishMode} onChange={(e) => set("publishMode", e.target.value as WizardDraft["publishMode"])} title="Yayın durumu">
            <option value="draft">Taslak</option><option value="publish">Yayında</option><option value="schedule">Planla</option>
          </select>
          {d.publishMode === "schedule" && <Input type="datetime-local" className="h-9 w-auto" value={d.scheduleAt} onChange={(e) => set("scheduleAt", e.target.value)} />}
          <Button type="button" size="sm" onClick={onPublish} disabled={busy === "publish"}>{busy === "publish" ? <><Loader2 className="size-4 animate-spin" /> Kaydediliyor…</> : <><Rocket className="size-4" /> {d.publishMode === "publish" ? "Yayınla" : d.publishMode === "schedule" ? "Planla" : "Taslak Kaydet"}</>}</Button>
        </div>
      </div>

      {/* Blog başlığı görünümü: öne çıkan görsel + başlık (bir blog sayfasındaki gibi) */}
      <article className="mb-4 overflow-hidden rounded-xl border">
        {d.featuredUrl && (
          <button type="button" onClick={() => setBox(d.featuredUrl!)} className="block w-full" title="Büyüt">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.featuredUrl} alt="Öne çıkan" className="max-h-72 w-full object-cover" />
          </button>
        )}
        <div className="p-4"><h1 className="text-2xl font-bold tracking-tight">{d.title || "Başlık"}</h1>{d.seoDescription && <p className="mt-1 text-sm text-muted-foreground">{d.seoDescription}</p>}</div>
      </article>

      <form ref={reviewForm}>
        <Label className="mb-1 block">İçerik (düzenlenebilir)</Label>
        <RichEditor name="content" defaultValue={d.content} />
      </form>
      <p className="mt-2 text-xs text-muted-foreground">Tam HTML kontrolü için editördeki <strong>kod (&lt;/&gt;)</strong> düğmesini kullanın. Görselin üstüne tıklayarak büyütebilirsiniz.</p>

      {/* Yazı ayarları: kategori/etiket/SEO (özellikle mevcut yazıyı düzenlerken) */}
      <div className="mt-4 rounded-lg border">
        <button type="button" onClick={() => setOpenSettings((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium hover:bg-muted/40">
          <Sparkles className="size-4 text-primary" /> Yazı Ayarları (kategori, etiket, SEO)
          <ChevronDownIcon open={openSettings} />
        </button>
        {openSettings && (
          <div className="grid gap-3 border-t p-3 lg:grid-cols-2">
            <div className="space-y-1.5"><Label>Kategoriler</Label><MultiSelect name="rCats" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={d.categoryIds.map(String)} placeholder="Kategori seç…" onChange={(v) => set("categoryIds", v.map(Number))} /></div>
            <div className="space-y-1.5"><Label>Etiketler</Label><MultiSelect name="rTags" options={tags.map((t) => ({ key: String(t.id), label: t.name }))} defaultValue={d.tagIds.map(String)} placeholder="Etiket seç…" onChange={(v) => set("tagIds", v.map(Number))} /></div>
            <div className="space-y-1.5"><Label>SEO Başlığı</Label><Input value={d.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} maxLength={80} /></div>
            <div className="space-y-1.5"><Label>Odak Anahtar Kelime</Label><Input value={d.focusKeyword} onChange={(e) => set("focusKeyword", e.target.value)} /></div>
            <div className="space-y-1.5 lg:col-span-2"><Label>Meta Açıklaması</Label><textarea className={inp + " min-h-16 py-2"} value={d.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} maxLength={180} /></div>
          </div>
        )}
      </div>

      {box && <Lightbox url={box} onClose={() => setBox(null)} />}
    </div>
  );
}
function ChevronDownIcon({ open }: { open: boolean }) { return <span className={cn("ml-auto text-muted-foreground transition-transform", open && "rotate-180")}>▾</span>; }

// GEO adımı — yapay zeka aramaları için optimizasyon ayarları.
function StepGeo({ d, set, busy, onFillQuestions }: { d: WizardDraft; set: SetFn; busy: string; onFillQuestions: () => void }) {
  const g = d.geo;
  const gset = <K extends keyof WizardDraft["geo"]>(k: K, v: WizardDraft["geo"][K]) => set("geo", { ...g, [k]: v });
  return (
    <div className="space-y-4">
      <SectionTitle icon={<Globe className="size-4 text-primary" />}>GEO — Yapay Zeka Aramaları için Optimizasyon</SectionTitle>
      <p className="text-xs text-muted-foreground">GEO (Generative Engine Optimization): içeriğin ChatGPT/Gemini gibi yapay zeka cevap motorlarında öne çıkması için ayarlar. SEO&apos;ya ek olarak çalışır.</p>
      <Toggle label="GEO Optimizasyonu" desc="AI aramaları için içeriği optimize et (doğrudan yanıt + soru-cevap netliği)." checked={g.enabled} onChange={(v) => gset("enabled", v)} />
      {g.enabled && <>
        <Toggle label="Sohbet / Soru-Cevap Tonu" desc="Kullanıcının sorabileceği soruları doğal biçimde karşılar." checked={g.conversational} onChange={(v) => gset("conversational", v)} />
        <Toggle label="Varlık / Terim Netliği" desc="Terimleri açıkça tanımlar; AI motorları bağlamı daha iyi anlar." checked={g.entityClarity} onChange={(v) => gset("entityClarity", v)} />
        <Toggle label="İstatistik / Kaynak Vurgusu" desc="Somut veri ve gerekçelerle güven verir." checked={g.citeStats} onChange={(v) => gset("citeStats", v)} />
        <Toggle label="Otorite / E-E-A-T Dili" desc="Uzmanlık ve deneyim hissettiren dil." checked={g.authorAuthority} onChange={(v) => gset("authorAuthority", v)} />
        <div className="space-y-1.5">
          <div className="flex items-center justify-between"><Label>Hedeflenen Sorular (her satıra bir soru)</Label><Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={onFillQuestions}>{busy === "geo" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile Doldur</Button></div>
          <textarea className={inp + " min-h-24 py-2"} value={g.targetQuestions} onChange={(e) => gset("targetQuestions", e.target.value)} placeholder={"Silikon kaç saatte kurur?\nDış cephe silikonu iç mekanda kullanılır mı?"} />
          <p className="text-xs text-muted-foreground">Bu sorular içerikte doğal biçimde yanıtlanır (AI cevap motorlarında öne çıkmak için).</p>
        </div>
      </>}
    </div>
  );
}

// Görsel büyütme (lightbox).
function Lightbox({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-6" onClick={onClose}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" className="max-h-[90vh] max-w-full rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <button type="button" onClick={onClose} className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-black shadow"><X className="size-5" /></button>
    </div>
  );
}

// Tıklayınca büyüyen görsel (önizleme).
function Thumb({ url, alt, className, onPreview }: { url: string; alt?: string; className?: string; onPreview: (u: string) => void }) {
  return (
    <button type="button" onClick={() => onPreview(url)} className={cn("group relative overflow-hidden rounded border", className)} title="Büyüt">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt ?? ""} className="size-full object-cover" />
      <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100"><ZoomIn className="size-5" /></span>
    </button>
  );
}

// ————————————————————————————————————— Yardımcılar —————————————————————————————————————
function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) { return <div className="flex items-center gap-2 text-sm font-semibold">{icon} {children}</div>; }
function Card({ active, onClick, icon, title, desc }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; desc: string }) {
  return <button type="button" onClick={onClick} className={cn("flex flex-col items-start gap-2 rounded-xl border p-4 text-left", active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")}><span className={cn("rounded-lg p-2", active ? "bg-primary/10 text-primary" : "bg-muted")}>{icon}</span><span className="font-medium">{title}</span><span className="text-xs text-muted-foreground">{desc}</span></button>;
}
function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex items-center justify-between rounded-lg border p-3"><span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{desc}</span></span><Switch checked={checked} onCheckedChange={onChange} /></label>;
}
function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) { return <div className="flex items-start justify-between gap-3 border-b py-1.5 text-sm last:border-0"><span className="text-muted-foreground">{k}</span><span className={cn("text-right", strong && "font-semibold")}>{v}</span></div>; }
