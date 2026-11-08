"use client";
// İçerikler > Yeni Üret — affiliate içerik ve videolarının TEK üretim yeri (2026-11-04; ürün detayında üretim yok).
// (1) ürünleri süz + seç → (2) içerik türü (varsayılan: blog yazısı) → (3) ayrıntılı ayarlar (dil, ton, kitle, bakış açısı, kelime hedefi,
// başlık/giriş stili, H2/H3, bölüm sayısı, içerik bölümleri, SSS sayısı, CTA, ürün kutusu yeri, SEO, video, yayın) → (4) üret →
// sonuç (gerçek kelime sayısı, YouTube senaryosu, video kuyruğu, site gönderimi) → düzenleyici.
// Blog yazıları affiliate_articles (WordPress yazısı); "Ürün sayfası içeriği" ve "YouTube senaryosu (ürün başına)" affiliate_contents.
import React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, Check, Loader2, Sparkles, X, CheckCircle2, AlertTriangle, Send, Pencil, Package, Scale, ListOrdered, BookOpen, Video,
  Swords, Shuffle, Wrench, Hammer, HelpCircle, FileText, Info,
} from "lucide-react";
import type { AffiliateListFacets, AffiliateProductBrief } from "@velocity/db";
import { Button } from "@/components/ui/button";

import { cn } from "@/lib/utils";
import { CONTENT_LANGS, CONTENT_TONES, CONTENT_LENGTHS, productLang, type ContentLength } from "@/lib/affiliate/content";
import { NEW_CONTENT_TYPES, isArticleKind, type NewContentType } from "@/lib/affiliate/articles";
import { defaultArticleSettings, settingsSummary, type ArticleSettings, type ArticleKind } from "@/lib/affiliate/articleSettings";
import {
  getAffiliateProductBriefsAction, generateAffiliateContentAction, generateAffiliateArticleAction, publishAffiliateToSite, fetchAffiliateProductsPage,
  generateArticleYoutubeAction, startArticleVideoAction, publishAffiliateArticleAction, getVideoEnvAction,
} from "../../actions";
import { AffiliateProductPicker } from "../../products/AffiliateProductPicker";
import { textareaCls } from "../../shared";
import { selectCls, NEW_CONTENT_HANDOFF_KEY } from "../../gridKit";
import { ArticleSettingsForm, Section, F, WordsField } from "./ArticleSettingsForm";
import { VideoOptionsFields, DEFAULT_VIDEO_CHOICE, videoRequest, videoBlocker, type VideoChoice, type VideoEnv } from "../VideoOptionsFields";

const STEPS = [
  { n: 1, title: "Ürünler", sub: "Süz ve seç" },
  { n: 2, title: "İçerik türü", sub: "Blog yazısı ya da diğer" },
  { n: 3, title: "Ayarlar", sub: "Uzunluk, SEO, video, yayın" },
  { n: 4, title: "Üret", sub: "Sonuç & yayın" },
];
const TYPE_ICON: Record<NewContentType, React.ReactNode> = {
  review: <Package className="size-5" />, compare: <Scale className="size-5" />, versus: <Swords className="size-5" />, roundup: <ListOrdered className="size-5" />,
  alternatives: <Shuffle className="size-5" />, guide: <BookOpen className="size-5" />, howto: <Wrench className="size-5" />, faq: <HelpCircle className="size-5" />, project: <Hammer className="size-5" />,
  page: <FileText className="size-5" />, youtube: <Video className="size-5" />,
};
const PICKER_BASE = { role: "main" as const, hasTitle: true };

/** Ürün sayfası içeriği / ürün başına YouTube senaryosu ayarları. */
interface ProductSettings { tone: string; words: number; ytLength: ContentLength; guidance: string; onlyMissing: boolean; skipEdited: boolean; publishAfter: boolean }
interface RowResult { id: string; ok: boolean; msg: string; skipped?: boolean; href?: string; title?: string; notes?: { ok: boolean; msg: string }[] }

const CONN_ERR = "Bağlantı hatası ya da zaman aşımı — içerik arka planda üretilmiş olabilir; İçerikler listesini kontrol edin.";

export function NewContentWizard({ facets }: { facets: AffiliateListFacets }) {
  const params = useSearchParams();
  const [step, setStep] = React.useState(1);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [briefs, setBriefs] = React.useState<Record<string, AffiliateProductBrief>>({});
  const [type, setType] = React.useState<NewContentType>("review");
  const [lang, setLang] = React.useState("auto");
  const [settings, setSettings] = React.useState<ArticleSettings>(defaultArticleSettings("review"));
  const [ps, setPs] = React.useState<ProductSettings>({ tone: "neutral", words: 1000, ytLength: "normal", guidance: "", onlyMissing: true, skipEdited: true, publishAfter: true });
  const [video, setVideo] = React.useState<VideoChoice>(DEFAULT_VIDEO_CHOICE);
  const [autoPublish, setAutoPublish] = React.useState(true);
  const [env, setEnv] = React.useState<VideoEnv | null>(null);
  const [running, setRunning] = React.useState(false);
  const [progress, setProgress] = React.useState("");
  const [results, setResults] = React.useState<RowResult[]>([]);
  const [pubResults, setPubResults] = React.useState<RowResult[]>([]);
  const stop = React.useRef(false);

  // Ürünler grid'inden / ürün detayından gelen seçim ("İçerik üret" / "Bu ürün için içerik üret").
  React.useEffect(() => {
    if (!params.get("secim")) return;
    try {
      const raw = sessionStorage.getItem(NEW_CONTENT_HANDOFF_KEY);
      if (raw) { const ids = JSON.parse(raw) as string[]; if (Array.isArray(ids)) setSelected(ids.slice(0, 200)); sessionStorage.removeItem(NEW_CONTENT_HANDOFF_KEY); }
    } catch { /* yok say */ }
  }, [params]);
  // Seçilenlerin adları (çipler + dil tahmini). Teklifler / bilgisi toplanmamışlar ayıklanır.
  React.useEffect(() => {
    const need = selected.filter((id) => !briefs[id]);
    if (!need.length) return;
    getAffiliateProductBriefsAction(need).then((r) => {
      if (!r.ok || !r.data) return;
      const map = Object.fromEntries(r.data.map((b) => [b.id, b]));
      setBriefs((m) => ({ ...m, ...map }));
      const bad = r.data.filter((b) => b.primaryId || !b.title).map((b) => b.id);
      if (bad.length) { setSelected((cur) => cur.filter((id) => !bad.includes(id))); toast.info(`${bad.length} ürün çıkarıldı (teklif ya da bilgisi toplanmamış).`); }
    }).catch(() => { /* çipler "…" kalır */ });
  }, [selected, briefs]);
  // Video ortamı (ücretsiz ses motorları + anahtarlar) — 3. adımda video seçenekleri için.
  React.useEffect(() => {
    if (step !== 3 || env) return;
    getVideoEnvAction().then((r) => { if (r.ok && r.data) setEnv(r.data); }).catch(() => { /* seçenek kapalı kalır */ });
  }, [step, env]);

  const meta = NEW_CONTENT_TYPES.find((t) => t.key === type)!;
  const isPost = meta.output === "post";
  const articleKind = isPost && isArticleKind(type) ? (type as ArticleKind) : null;
  const countOk = (t: (typeof NEW_CONTENT_TYPES)[number]) => (t.multi ? selected.length >= t.min && selected.length <= t.max : selected.length >= 1 && selected.length <= t.max);
  const sites = settings.sites;
  const setSites = (ids: string[]) => setSettings((s) => ({ ...s, sites: ids }));

  /** Dil: seçili ya da (otomatik) hedef sitenin dili → ürünün dili. */
  const siteLang = () => facets.sites.find((x) => sites.includes(x.id) && x.lang)?.lang;
  const langFor = (id: string) => {
    if (lang !== "auto") return lang;
    const sl = siteLang();
    if (sl) return sl;
    const b = briefs[id];
    return b ? productLang(b) : "en";
  };
  const multiLang = () => (lang !== "auto" ? lang : siteLang() || facets.sites.find((s) => s.lang)?.lang || (briefs[selected[0]] ? productLang(briefs[selected[0]]) : "tr"));
  /** Video seçenekleri için dil (tek dil belirlenebiliyorsa). */
  const videoLang = lang !== "auto" ? lang : meta.multi ? multiLang() : (siteLang() ?? (selected.length === 1 && briefs[selected[0]] ? productLang(briefs[selected[0]]) : "auto"));

  const pickType = (t: NewContentType) => {
    setType(t);
    if (isArticleKind(t)) {
      // Tür değişince türe özgü varsayılanlar (kelime, başlık stili, bölümler); kullanıcının genel seçimleri korunur.
      const d = defaultArticleSettings(t);
      setSettings((s) => ({ ...s, words: d.words, titleStyle: d.titleStyle, include: d.include, faqCount: d.faqCount }));
    }
  };

  const canNext = () => {
    if (step === 1) return selected.length > 0;
    if (step === 2) return countOk(meta);
    return true;
  };
  const next = () => {
    if (!canNext()) {
      toast.error(step === 1 ? "En az bir ürün seçin." : meta.multi ? `${meta.label} için ${meta.min === meta.max ? meta.min : `${meta.min}–${meta.max}`} ürün seçin.` : `En çok ${meta.max} ürün seçin.`);
      return;
    }
    if (step === 2 && isPost && !settings.topic) {
      const cat = briefs[selected[0]]?.categoryName;
      if (cat) setSettings((s) => ({ ...s, topic: cat }));
    }
    setStep((x) => Math.min(4, x + 1));
  };

  // ── Üret: blog yazıları ─────────────────────────────────────────────────────
  const runArticles = async () => {
    if (!articleKind) return;
    setRunning(true); stop.current = false; setResults([]); setPubResults([]);
    const groups = meta.multi ? [selected] : selected.map((id) => [id]);
    let ok = 0;
    for (let gi = 0; gi < groups.length; gi++) {
      if (stop.current) break;
      const ids = groups[gi];
      const l = meta.multi ? multiLang() : langFor(ids[0]);
      const rowId = ids.join(",");
      const label = meta.multi ? meta.label : (briefs[ids[0]]?.title ?? "…");
      setProgress(`${gi + 1}/${groups.length} · yazı üretiliyor: ${label.slice(0, 60)}`);
      let articleId: string | undefined;
      const notes: { ok: boolean; msg: string }[] = [];
      try {
        const r = await generateAffiliateArticleAction({ kind: articleKind, lang: l, productIds: ids, options: settings as unknown as Record<string, unknown> });
        const res = r.ok ? r.data : undefined;
        if (!res?.ok || !res.id) { setResults((x) => [...x, { id: rowId, ok: false, title: label, msg: (r.ok ? res?.error : r.error) ?? "Üretilemedi" }]); continue; }
        articleId = res.id;
        ok++;
        const fitMsg = res.fit === "short" ? " — hedefin altında" : res.fit === "long" ? " — hedefin üstünde" : "";
        notes.push({ ok: res.fit === "ok", msg: `${(res.words ?? 0).toLocaleString("tr-TR")} kelime (hedef ${(res.targetWords ?? settings.words).toLocaleString("tr-TR")})${fitMsg} · ${l.toUpperCase()}` });
      } catch {
        setResults((x) => [...x, { id: rowId, ok: false, title: label, msg: CONN_ERR }]);
        continue;
      }
      const href = `/affiliate/contents/articles/${articleId}`;
      const push = () => setResults((x) => [...x.filter((y) => y.id !== rowId), { id: rowId, ok: true, title: label, msg: "Üretildi", href, notes: [...notes] }]);
      push();
      if (video.youtube && !stop.current) {
        setProgress(`${gi + 1}/${groups.length} · YouTube senaryosu yazılıyor`);
        try {
          const y = await generateArticleYoutubeAction(articleId, video.ytLength);
          notes.push(y.ok && y.data?.ok ? { ok: true, msg: "YouTube senaryosu eklendi" } : { ok: false, msg: `YouTube senaryosu: ${(y.ok ? y.data?.error : y.error) ?? "üretilemedi"}` });
        } catch { notes.push({ ok: false, msg: "YouTube senaryosu: bağlantı hatası" }); }
        push();
      }
      if (video.ai && !stop.current) {
        setProgress(`${gi + 1}/${groups.length} · video senaryosu yazılıyor ve kuyruğa alınıyor`);
        try {
          const v = await startArticleVideoAction(articleId, videoRequest(video));
          notes.push(v.ok ? { ok: true, msg: "AI video kuyruğa alındı (hazır olunca yazının altına eklenir)" } : { ok: false, msg: `AI video: ${v.error}` });
        } catch { notes.push({ ok: false, msg: "AI video: bağlantı hatası" }); }
        push();
      }
      if (autoPublish && sites.length && !stop.current) {
        for (const siteId of sites) {
          const name = facets.sites.find((x) => x.id === siteId)?.name ?? "site";
          setProgress(`${gi + 1}/${groups.length} · ${name} sitesine gönderiliyor`);
          try {
            const p = await publishAffiliateArticleAction(articleId, siteId, { status: settings.publishStatus, publishMissing: true, disclosure: settings.disclosure });
            const pr = p.ok ? p.data : undefined;
            notes.push(pr?.ok
              ? { ok: true, msg: `${name}: ${settings.publishStatus === "publish" ? "yayınlandı" : "taslak olarak gönderildi"}${pr.warning ? ` · ${pr.warning}` : ""}` }
              : { ok: false, msg: `${name}: ${(p.ok ? pr?.error : p.error) ?? "gönderilemedi"}` });
          } catch { notes.push({ ok: false, msg: `${name}: bağlantı hatası` }); }
          push();
        }
      }
    }
    setRunning(false); setProgress("");
    if (ok) toast.success(`${ok} yazı üretildi.`); else toast.error("Yazı üretilemedi.");
  };

  // ── Üret: ürün sayfası içeriği / ürün başına YouTube senaryosu ──────────────
  const runPerProduct = async () => {
    const kind = type === "youtube" ? "youtube" : "page";
    setRunning(true); stop.current = false; setResults([]); setPubResults([]);
    const existing = new Map<string, { lang: string; kind: string; edited: boolean }[]>();
    try {
      const page = await fetchAffiliateProductsPage({ pageIndex: 0, pageSize: 500, sorting: [], globalFilter: "" }, { ids: selected });
      for (const r of page.rows) existing.set(r.id, r.contents);
    } catch { /* yoksa hepsi üretilir */ }
    const style = kind === "page" ? { tone: ps.tone, words: ps.words, guidance: ps.guidance } : { tone: ps.tone, length: ps.ytLength, guidance: ps.guidance };
    let ok = 0;
    for (let i = 0; i < selected.length; i++) {
      const id = selected[i];
      if (stop.current) break;
      setProgress(`${i + 1}/${selected.length} · ${(briefs[id]?.title ?? "").slice(0, 60)}`);
      const l = langFor(id);
      const href = `/affiliate/contents/product/${id}?tur=${kind}&dil=${l}`;
      const cur = (existing.get(id) ?? []).find((c) => c.kind === kind && c.lang === l);
      if (cur && ps.onlyMissing) { setResults((x) => [...x, { id, ok: true, skipped: true, href, msg: `Zaten var (${l.toUpperCase()}), atlandı` }]); continue; }
      if (cur?.edited && ps.skipEdited) { setResults((x) => [...x, { id, ok: true, skipped: true, href, msg: "Elle düzenlenmiş, atlandı" }]); continue; }
      try {
        const r = await generateAffiliateContentAction(id, l, kind, !ps.skipEdited, style);
        const res = r.ok ? r.data : undefined;
        if (res?.ok) { ok++; setResults((x) => [...x, { id, ok: true, href, msg: `Üretildi (${l.toUpperCase()}${res.words ? ` · ${res.words.toLocaleString("tr-TR")} kelime` : ""})` }]); }
        else setResults((x) => [...x, { id, ok: false, href, msg: (r.ok ? res?.error : r.error) ?? "Hata" }]);
      } catch { setResults((x) => [...x, { id, ok: false, href, msg: CONN_ERR }]); }
    }
    setRunning(false); setProgress("");
    toast.success(`${ok} içerik üretildi.`);
    if (kind === "page" && ps.publishAfter && sites.length && ok && !stop.current) await publishProducts();
  };
  /** Ürün sayfası içerikleri: başarılı ürünleri seçili sitelere gönder (sitenin dilindeki içerik gider). */
  const publishProducts = async (fromResults?: RowResult[]) => {
    const ids = (fromResults ?? results).filter((r) => r.ok && !r.skipped).map((r) => r.id);
    const list = ids.length ? ids : selected;
    if (!list.length || !sites.length) return;
    setRunning(true); stop.current = false; setPubResults([]);
    let ok = 0;
    for (const id of list) {
      for (const siteId of sites) {
        if (stop.current) break;
        const site = facets.sites.find((x) => x.id === siteId)?.name ?? "site";
        try {
          const r = await publishAffiliateToSite(id, siteId);
          const res = r.ok ? r.data : undefined;
          if (res?.ok) { ok++; setPubResults((x) => [...x, { id: `${id}:${siteId}`, ok: true, msg: `${site}: ${res.created ? "oluşturuldu" : "güncellendi"}${res.warning ? ` · ${res.warning}` : ""}` }]); }
          else setPubResults((x) => [...x, { id: `${id}:${siteId}`, ok: false, msg: `${site}: ${(r.ok ? res?.error : r.error) ?? "hata"}` }]);
        } catch { setPubResults((x) => [...x, { id: `${id}:${siteId}`, ok: false, msg: `${site}: bağlantı hatası` }]); }
      }
    }
    setRunning(false);
    toast.success(`${ok} ürün sayfası sitede güncellendi.`);
  };

  const done = results.length > 0 && !running;
  const nameOf = (id: string) => briefs[id]?.title || "…";
  const reqCount = isPost
    ? (meta.multi ? 1 : selected.length) * (1 + (video.youtube ? 1 : 0) + (video.ai ? 1 : 0))
    : selected.length;
  const blogTypes = NEW_CONTENT_TYPES.filter((t) => t.output === "post");
  const otherTypes = NEW_CONTENT_TYPES.filter((t) => t.output !== "post");

  const TypeCard = ({ t }: { t: (typeof NEW_CONTENT_TYPES)[number] }) => {
    const ok = countOk(t);
    return (
      <button type="button" onClick={() => pickType(t.key)}
        className={cn("flex items-start gap-3 rounded-xl border p-4 text-left transition", type === t.key ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40", !ok && "opacity-60")}>
        <span className="mt-0.5 text-primary">{TYPE_ICON[t.key]}</span>
        <span className="min-w-0">
          <span className="block font-medium">{t.label}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{t.desc}</span>
          <span className={cn("mt-1.5 block text-[11px]", ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
            {t.multi ? `${t.min === t.max ? t.min : `${t.min}–${t.max}`} ürün · tek yazı` : t.output === "post" ? `ürün başına ayrı yazı · ${selected.length} yazı` : `ürün başına · ${selected.length} AI isteği`}
            {!ok ? ` — şu an ${selected.length} ürün seçili` : ""}
          </span>
        </span>
      </button>
    );
  };

  const SitesPicker = () => facets.sites.length ? (
    <div className="flex flex-wrap gap-3 rounded-md border p-3 text-sm">
      {facets.sites.map((x) => (
        <label key={x.id} className="flex items-center gap-2">
          <input type="checkbox" checked={sites.includes(x.id)} onChange={(e) => setSites(e.target.checked ? [...sites, x.id] : sites.filter((i) => i !== x.id))} />
          {x.name}{x.lang ? <span className="text-xs text-muted-foreground">({x.lang.toUpperCase()})</span> : null}
        </label>
      ))}
    </div>
  ) : <p className="text-xs text-muted-foreground">Affiliate sitesi yok — içerik yalnız panelde kaydedilir. <Link href="/affiliate/sites" className="underline">Site ekle</Link></p>;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-4 flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" asChild><Link href="/affiliate/contents"><ArrowLeft className="size-4" /> İçeriklere dön</Link></Button>
        <span className="text-lg font-semibold">Yeni içerik üret</span>
        <div className="ml-auto flex gap-2">
          {step > 1 && !running && <Button type="button" variant="outline" size="sm" onClick={() => setStep((x) => x - 1)}>Geri</Button>}
          {step < 4 && <Button type="button" size="sm" onClick={next}>Devam et <ArrowRight className="size-4" /></Button>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        <ol className="space-y-1">
          {STEPS.map((st) => {
            const active = st.n === step, isDone = st.n < step;
            return (
              <li key={st.n}>
                <button type="button" onClick={() => st.n < step && !running && setStep(st.n)} disabled={st.n > step || running}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left", active && "bg-muted", st.n > step && "opacity-50")}>
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold", isDone ? "bg-emerald-500 text-white" : active ? "bg-primary text-primary-foreground" : "border")}>{isDone ? <Check className="size-4" /> : st.n}</span>
                  <span><span className={cn("block text-sm font-medium", active && "text-primary")}>{st.title}</span><span className="block text-xs text-muted-foreground">{st.n === 1 && selected.length ? `${selected.length} ürün seçili` : st.n === 2 && step > 2 ? meta.label : st.sub}</span></span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="min-w-0 space-y-4 rounded-xl border p-5">
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-muted-foreground">Seçili ({selected.length}):</span>
              {selected.slice(0, 24).map((id, i) => (
                <span key={id} className="inline-flex max-w-[260px] items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2 text-xs">
                  {type === "alternatives" && i === 0 && <span className="rounded bg-primary/10 px-1 text-[10px] text-primary">referans</span>}
                  <span className="truncate">{nameOf(id)}</span>
                  {!running && step < 4 && <button type="button" onClick={() => setSelected((c) => c.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-muted" aria-label="Çıkar"><X className="size-3" /></button>}
                </span>
              ))}
              {selected.length > 24 && <span className="text-xs text-muted-foreground">+{selected.length - 24}</span>}
            </div>
          )}

          {step === 1 && (
            <>
              <p className="text-sm text-muted-foreground">İçerik üretilecek ürünleri süzüp seçin. Teklifler (başka ürünün platform düğmesi) ve bilgisi toplanmamış ürünler listelenmez.</p>
              <AffiliateProductPicker facets={facets} selected={selected} onChange={setSelected} base={PICKER_BASE} storeKey="affiliate:picker:newContent" max={200} hide={["role"]} />
            </>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div>
                  <p className="text-sm font-semibold">Blog yazısı <span className="font-normal text-muted-foreground">— sitede WordPress yazısı olarak yayınlanır (önerilen)</span></p>
                  <p className="text-xs text-muted-foreground">Ürün kutuları ve teknik tablo PivoAffiliate kısa kodlarıyla; istenirse altına AI video ve YouTube senaryosu eklenir.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">{blogTypes.map((t) => <TypeCard key={t.key} t={t} />)}</div>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold">Diğer <span className="font-normal text-muted-foreground">— blog yazısı değil</span></p>
                <div className="grid gap-3 md:grid-cols-2">{otherTypes.map((t) => <TypeCard key={t.key} t={t} />)}</div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span className="text-primary">{TYPE_ICON[type]}</span> <strong>{meta.label}</strong>
                <span className="text-muted-foreground">· {selected.length} ürün {meta.multi ? "→ 1 yazı" : isPost ? `→ ${selected.length} yazı` : ""}</span>
                <div className="ml-auto">
                  <select value={lang} onChange={(e) => setLang(e.target.value)} className={cn(selectCls, "h-8 w-auto")} aria-label="Dil">
                    <option value="auto">Dil: hedef sitenin / ürünün dili</option>
                    {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>Dil: {l.label}{facets.sites.some((x) => x.lang === l.code) ? " (site dili)" : ""}</option>)}
                  </select>
                </div>
              </div>

              {articleKind && (
                <>
                  <ArticleSettingsForm kind={articleKind} value={settings} onChange={setSettings} productCount={meta.multi ? selected.length : 1} />
                  <Section title="Video" desc="Yazının altına AI video ve/veya panelde YouTube senaryosu.">
                    <VideoOptionsFields env={env} lang={videoLang} value={video} onChange={setVideo} />
                  </Section>
                  <Section title="Yayın">
                    <F label="Hedef site(ler)"><SitesPicker /></F>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoPublish} disabled={!sites.length} onChange={(e) => setAutoPublish(e.target.checked)} /> Üretimden sonra hemen gönder</label>
                      <F label="Yayın durumu">
                        <select className={selectCls} value={settings.publishStatus} onChange={(e) => setSettings((s) => ({ ...s, publishStatus: e.target.value === "publish" ? "publish" : "draft" }))}>
                          <option value="draft">Taslak (sitede kontrol edip yayınlarım)</option>
                          <option value="publish">Hemen yayınla</option>
                        </select>
                      </F>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.featuredImage} onChange={(e) => setSettings((s) => ({ ...s, featuredImage: e.target.checked }))} /> Öne çıkan görsel (ilk ürünün görseli)</label>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.internalLinks} onChange={(e) => setSettings((s) => ({ ...s, internalLinks: e.target.checked }))} /> İç bağlantılar (sitedeki ilgili yazılar)</label>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.disclosure} onChange={(e) => setSettings((s) => ({ ...s, disclosure: e.target.checked }))} /> Yazı başında ortaklık bildirimi</label>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Sitede olmayan ürünler önce ürün sayfası olarak gönderilir (ürün kutuları için gerekli). Gönderimi sonra düzenleyiciden de yapabilirsiniz.</p>
                  </Section>
                  <Section title="Ek yönlendirme (isteğe bağlı)">
                    <textarea rows={3} maxLength={1000} className={textareaCls} value={settings.guidance} onChange={(e) => setSettings((s) => ({ ...s, guidance: e.target.value }))}
                      placeholder="ör. Küçük ofislere hitap et, enerji tüketimine ve sarf malzemesine değin, kısa paragraflar kullan." />
                    <p className="text-[11px] text-muted-foreground">Güvenli mod her zaman geçerlidir: fiyat, indirim, “en ucuz” gibi iddialar, uydurma puan/yorum, “test ettik” ve verilerde olmayan özellikler yazılmaz.</p>
                  </Section>
                </>
              )}

              {!articleKind && (
                <>
                  <Section title="Temel">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <F label="Ton">
                        <select className={selectCls} value={ps.tone} onChange={(e) => setPs((p) => ({ ...p, tone: e.target.value }))}>
                          {CONTENT_TONES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                        </select>
                      </F>
                      {type === "youtube" && (
                        <F label="Konuşma süresi">
                          <select className={selectCls} value={ps.ytLength} onChange={(e) => setPs((p) => ({ ...p, ytLength: e.target.value as ContentLength }))}>
                            {CONTENT_LENGTHS.map((l) => <option key={l.key} value={l.key}>{l.label}{l.key === "short" ? " (2-3 dk)" : l.key === "normal" ? " (4-6 dk)" : " (7-9 dk)"}</option>)}
                          </select>
                        </F>
                      )}
                    </div>
                    {type === "page" && <WordsField label="İnceleme metni uzunluğu (kelime)" value={ps.words} onChange={(n) => setPs((p) => ({ ...p, words: n }))} />}
                    <div className="flex flex-wrap gap-4 text-sm">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={ps.onlyMissing} onChange={(e) => setPs((p) => ({ ...p, onlyMissing: e.target.checked }))} /> Yalnız bu dilde içeriği olmayanlar</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={ps.skipEdited} onChange={(e) => setPs((p) => ({ ...p, skipEdited: e.target.checked }))} /> Elle düzenlenmişleri atla (düzenlemeler korunur)</label>
                    </div>
                  </Section>
                  {type === "page" ? (
                    <Section title="Yayın" desc="Ürün sayfası içeriği, ürün siteye gönderildiğinde sitenin dilindeki inceleme sayfasını doldurur.">
                      <F label="Hedef site(ler)"><SitesPicker /></F>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ps.publishAfter} disabled={!sites.length} onChange={(e) => setPs((p) => ({ ...p, publishAfter: e.target.checked }))} /> Üretimden sonra ürünleri bu sitelerde gönder / güncelle</label>
                    </Section>
                  ) : (
                    <p className="flex gap-2 rounded-lg border p-3 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> YouTube senaryosu siteye gönderilmez. Ürün için AI video: İçerikler &gt; ürün içerikleri &gt; Video (AI); blog yazısının altına video için bir blog türü seçip Ayarlar &gt; Video.</p>
                  )}
                  <Section title="Ek yönlendirme (isteğe bağlı)">
                    <textarea rows={3} maxLength={1000} className={textareaCls} value={ps.guidance} onChange={(e) => setPs((p) => ({ ...p, guidance: e.target.value }))}
                      placeholder="ör. Küçük ofislere hitap et, kısa paragraflar kullan." />
                  </Section>
                </>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p><strong>{meta.label}</strong> · {selected.length} ürün · {lang === "auto" ? (meta.multi ? `dil: ${multiLang().toUpperCase()}` : "dil: site / ürün dili") : `dil: ${lang.toUpperCase()}`}</p>
                {articleKind && <p className="mt-1 text-xs text-muted-foreground">{settingsSummary(settings)}</p>}
                {articleKind && (video.youtube || video.ai) && <p className="mt-1 text-xs text-muted-foreground">Video: {[video.youtube ? "YouTube senaryosu" : "", video.ai ? "AI video (yazının altına)" : ""].filter(Boolean).join(" + ")}</p>}
                <p className="mt-1 text-xs text-muted-foreground">
                  En çok {reqCount} AI isteği. Hedef: {sites.length ? facets.sites.filter((x) => sites.includes(x.id)).map((x) => x.name).join(", ") : "yalnız panel"}
                  {isPost && sites.length ? (autoPublish ? ` · ${settings.publishStatus === "publish" ? "hemen yayınlanır" : "taslak olarak gönderilir"}` : " · gönderim düzenleyiciden") : ""}
                </p>
                {articleKind && video.ai && videoBlocker(env, videoLang) && <p className="mt-1 flex gap-1 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="size-3.5" /> {videoBlocker(env, videoLang)}</p>}
              </div>
              {!results.length && !running && (
                <Button onClick={articleKind ? runArticles : runPerProduct}><Sparkles className="size-4" /> Üret</Button>
              )}
              {running && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Loader2 className="size-4 animate-spin" /> <span className="text-muted-foreground">{progress || "Üretiliyor…"} — uzun yazılar 1–3 dakika sürebilir.</span>
                  <Button variant="outline" size="sm" onClick={() => { stop.current = true; }}>Durdur</Button>
                </div>
              )}
              {results.length > 0 && (
                <ul className="max-h-[55vh] divide-y overflow-auto rounded-md border">
                  {results.map((r) => (
                    <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
                      <div className="flex items-center gap-3">
                        {r.ok ? <CheckCircle2 className={cn("size-4 shrink-0", r.skipped ? "text-muted-foreground" : "text-emerald-600")} /> : <AlertTriangle className="size-4 shrink-0 text-destructive" />}
                        <span className="min-w-0 flex-1 truncate">{r.title ?? nameOf(r.id)}</span>
                        <span className={cn("shrink-0 text-xs", r.ok ? "text-muted-foreground" : "text-destructive")}>{r.msg}</span>
                        {r.href && <Link href={r.href} className="inline-flex shrink-0 items-center gap-1 text-xs text-primary underline"><Pencil className="size-3" /> {isPost ? "Düzenleyicide aç" : "Önizle / düzenle"}</Link>}
                      </div>
                      {r.notes?.length ? (
                        <ul className="space-y-0.5 pl-7 text-xs">
                          {r.notes.map((n, i) => <li key={i} className={cn("flex items-start gap-1", n.ok ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>{n.ok ? <Check className="mt-0.5 size-3" /> : <AlertTriangle className="mt-0.5 size-3" />} {n.msg}</li>)}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {done && type === "page" && sites.length > 0 && results.some((r) => r.ok) && !pubResults.length && (
                <Button onClick={() => publishProducts()}><Send className="size-4" /> Seçili sitelerde yayınla / güncelle ({results.filter((r) => r.ok && !r.skipped).length || selected.length} ürün × {sites.length} site)</Button>
              )}
              {pubResults.length > 0 && (
                <ul className="max-h-[40vh] space-y-1 overflow-auto rounded-md border p-2 text-xs">
                  {pubResults.map((r) => <li key={r.id} className={cn("flex items-start gap-1.5", !r.ok && "text-destructive")}>{r.ok ? <CheckCircle2 className="mt-0.5 size-3.5 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-3.5" />} {nameOf(r.id.split(":")[0]).slice(0, 60)} — {r.msg}</li>)}
                </ul>
              )}
              {done && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" asChild><Link href="/affiliate/contents">İçeriklere dön</Link></Button>
                  <Button variant="outline" onClick={() => { setResults([]); setPubResults([]); }}>Aynı ayarlarla tekrar üret</Button>
                  <Button variant="outline" onClick={() => { setResults([]); setPubResults([]); setStep(1); setSelected([]); }}>Yeni üretim</Button>
                </div>
              )}
              {articleKind && video.ai && done && (
                <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> Video sunucuda arka planda üretilir (birkaç dakika). Durumu İçerikler listesindeki “Video” sütununda ya da yazı düzenleyicisinde görürsünüz; hazır olunca sitedeki yazı otomatik güncellenir.</p>
              )}

            </div>
          )}
        </div>
      </div>
    </div>
  );
}
