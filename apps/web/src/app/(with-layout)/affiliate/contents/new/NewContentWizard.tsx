"use client";
// İçerikler > Yeni Üret: (1) ürünleri süz + seç → (2) içerik türü → (3) dil / ton / uzunluk / konu / ek yönlendirme / hedef siteler →
// (4) üret → önizle / düzenle / kaydet / sitede yayınla. Tekli inceleme ve YouTube ürün başına (affiliate_contents; düzenleme ürün
// detayında), karşılaştırma / "en iyi X" / rehber tek yazı (affiliate_articles → düzenleyici + WordPress yazısı olarak yayın).
import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles, X, CheckCircle2, AlertTriangle, Send, Pencil, Package, Scale, ListOrdered, BookOpen, Video } from "lucide-react";
import type { AffiliateListFacets, AffiliateProductBrief } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { CONTENT_LANGS, CONTENT_TONES, CONTENT_LENGTHS, productLang, type ContentLength } from "@/lib/affiliate/content";
import { NEW_CONTENT_TYPES, type NewContentType } from "@/lib/affiliate/articles";
import {
  getAffiliateProductBriefsAction, generateAffiliateContentAction, generateAffiliateArticleAction, publishAffiliateToSite, fetchAffiliateProductsPage,
} from "../../actions";
import { AffiliateProductPicker } from "../../products/AffiliateProductPicker";
import { textareaCls } from "../../shared";
import { selectCls, NEW_CONTENT_HANDOFF_KEY } from "../../gridKit";

const STEPS = [
  { n: 1, title: "Ürünler", sub: "Süz ve seç" },
  { n: 2, title: "İçerik türü", sub: "" },
  { n: 3, title: "Ayarlar", sub: "Dil, ton, hedef" },
  { n: 4, title: "Üret", sub: "Önizle & yayınla" },
];
const TYPE_ICON: Record<NewContentType, React.ReactNode> = {
  review: <Package className="size-5" />, compare: <Scale className="size-5" />, roundup: <ListOrdered className="size-5" />,
  guide: <BookOpen className="size-5" />, youtube: <Video className="size-5" />,
};
const PICKER_BASE = { role: "main" as const, hasTitle: true };

interface Settings { lang: string; tone: string; length: ContentLength; topic: string; guidance: string; sites: string[]; onlyMissing: boolean; skipEdited: boolean }
interface RowResult { id: string; ok: boolean; msg: string; skipped?: boolean }

export function NewContentWizard({ facets }: { facets: AffiliateListFacets }) {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = React.useState(1);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [briefs, setBriefs] = React.useState<Record<string, AffiliateProductBrief>>({});
  const [type, setType] = React.useState<NewContentType | null>(null);
  const firstSiteLang = facets.sites.find((s) => s.lang)?.lang ?? "";
  const [s, setS] = React.useState<Settings>({ lang: "auto", tone: "neutral", length: "normal", topic: "", guidance: "", sites: [], onlyMissing: true, skipEdited: true });
  const setK = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<RowResult[]>([]);
  const [pubResults, setPubResults] = React.useState<RowResult[]>([]);
  const stop = React.useRef(false);

  // Ürünler grid'inden gelen seçim (toplu "İçerik üret").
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
    });
  }, [selected, briefs]);

  const meta = type ? NEW_CONTENT_TYPES.find((t) => t.key === type)! : null;
  const countOk = (t: (typeof NEW_CONTENT_TYPES)[number]) => selected.length >= t.min && selected.length <= t.max;
  const multi = !!meta?.multi;
  // Çok ürünlüde "otomatik" dil = ilk hedef sitenin dili ya da ilk ürünün dili.
  const autoLang = () => {
    const site = facets.sites.find((x) => s.sites.includes(x.id) && x.lang)?.lang;
    const b = briefs[selected[0]];
    return site || firstSiteLang || (b ? productLang(b) : "tr");
  };
  const langFor = (id: string) => {
    if (s.lang !== "auto") return s.lang;
    const site = facets.sites.find((x) => s.sites.includes(x.id) && x.lang)?.lang;
    if (site) return site;
    const b = briefs[id];
    return b ? productLang(b) : "en";
  };
  const style = { tone: s.tone, length: s.length, guidance: s.guidance };

  const canNext = () => {
    if (step === 1) return selected.length > 0;
    if (step === 2) return !!meta && countOk(meta);
    return true;
  };
  const next = () => {
    if (!canNext()) { toast.error(step === 1 ? "En az bir ürün seçin." : meta ? `${meta.label} için ${meta.min}–${meta.max} ürün seçin.` : "Bir içerik türü seçin."); return; }
    if (step === 2 && multi && !s.topic) {
      const cat = briefs[selected[0]]?.categoryName;
      if (cat) setK("topic", cat);
    }
    setStep((x) => Math.min(4, x + 1));
  };

  // ── Üret ───────────────────────────────────────────────────────────────────
  const runPerProduct = async () => {
    if (!meta || multi) return;
    const kind = type === "youtube" ? "youtube" : "page";
    setRunning(true); stop.current = false; setResults([]); setPubResults([]);
    // Var olan içerikler (yalnız eksikleri üret / elle düzenlenmişleri atla).
    const existing = new Map<string, { lang: string; kind: string; edited: boolean }[]>();
    try {
      const page = await fetchAffiliateProductsPage({ pageIndex: 0, pageSize: 500, sorting: [], globalFilter: "" }, { ids: selected });
      for (const r of page.rows) existing.set(r.id, r.contents);
    } catch { /* yoksa hepsi üretilir */ }
    let ok = 0;
    for (const id of selected) {
      if (stop.current) break;
      const lang = langFor(id);
      const cur = (existing.get(id) ?? []).find((c) => c.kind === kind && c.lang === lang);
      if (cur && s.onlyMissing) { setResults((x) => [...x, { id, ok: true, skipped: true, msg: `Zaten var (${lang.toUpperCase()}), atlandı` }]); continue; }
      if (cur?.edited && s.skipEdited) { setResults((x) => [...x, { id, ok: true, skipped: true, msg: "Elle düzenlenmiş, atlandı" }]); continue; }
      try {
        const r = await generateAffiliateContentAction(id, lang, kind, !s.skipEdited, style);
        const res = r.ok ? r.data : undefined;
        if (res?.ok) { ok++; setResults((x) => [...x, { id, ok: true, msg: `Üretildi (${lang.toUpperCase()})` }]); }
        else setResults((x) => [...x, { id, ok: false, msg: (r.ok ? res?.error : r.error) ?? "Hata" }]);
      } catch { setResults((x) => [...x, { id, ok: false, msg: "Bağlantı hatası" }]); }
    }
    setRunning(false);
    toast.success(`${ok} içerik üretildi.`);
  };
  const runArticle = async () => {
    if (!meta || !multi || !type) return;
    setRunning(true); setResults([]);
    try {
      const r = await generateAffiliateArticleAction({ kind: type, lang: s.lang === "auto" ? autoLang() : s.lang, productIds: selected, options: { ...style, topic: s.topic } });
      const res = r.ok ? r.data : undefined;
      if (res?.ok && res.id) {
        toast.success("İçerik üretildi — önizleyip düzenleyebilir, siteye gönderebilirsiniz.");
        router.push(`/affiliate/contents/articles/${res.id}?yeni=1${s.sites.length ? `&siteler=${s.sites.join(",")}` : ""}`);
        return;
      }
      setResults([{ id: "x", ok: false, msg: (r.ok ? res?.error : r.error) ?? "Üretilemedi" }]);
    } catch { setResults([{ id: "x", ok: false, msg: "Bağlantı hatası" }]); }
    setRunning(false);
  };
  /** Tekli incelemeler: başarılı ürünleri seçili sitelere gönder (sitenin dilindeki içerik gider). */
  const publishProducts = async () => {
    const ids = results.filter((r) => r.ok).map((r) => r.id);
    if (!ids.length || !s.sites.length) return;
    setRunning(true); stop.current = false; setPubResults([]);
    let ok = 0;
    for (const id of ids) {
      for (const siteId of s.sites) {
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
    toast.success(`${ok} sayfa sitede güncellendi.`);
  };

  const done = results.length > 0 && !running;
  const nameOf = (id: string) => briefs[id]?.title || "…";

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
                  <span><span className={cn("block text-sm font-medium", active && "text-primary")}>{st.title}</span>{st.sub && <span className="block text-xs text-muted-foreground">{st.n === 1 && selected.length ? `${selected.length} ürün seçili` : st.sub}</span>}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="min-w-0 space-y-4 rounded-xl border p-5">
          {/* Seçili ürün çipleri (her adımda). */}
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-muted-foreground">Seçili ({selected.length}):</span>
              {selected.slice(0, 24).map((id) => (
                <span key={id} className="inline-flex max-w-[260px] items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2 text-xs">
                  <span className="truncate">{nameOf(id)}</span>
                  {!running && step < 4 && <button type="button" onClick={() => setSelected((c) => c.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-muted" aria-label="Çıkar"><X className="size-3" /></button>}
                </span>
              ))}
              {selected.length > 24 && <span className="text-xs text-muted-foreground">+{selected.length - 24}</span>}
            </div>
          )}

          {step === 1 && (
            <>
              <p className="text-sm text-muted-foreground">Ürünleri süzün ve içerik üretilecekleri seçin (tek ya da çok ürün). Teklifler (başka ürünün platform düğmesi) ve bilgisi toplanmamış ürünler listelenmez.</p>
              <AffiliateProductPicker facets={facets} selected={selected} onChange={setSelected} base={PICKER_BASE} storeKey="affiliate:picker:newContent" max={200} hide={["role"]} />
            </>
          )}

          {step === 2 && (
            <div className="grid gap-3 md:grid-cols-2">
              {NEW_CONTENT_TYPES.map((t) => {
                const ok = countOk(t);
                return (
                  <button key={t.key} type="button" onClick={() => setType(t.key)}
                    className={cn("flex items-start gap-3 rounded-xl border p-4 text-left transition", type === t.key ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40", !ok && "opacity-60")}>
                    <span className="mt-0.5 text-primary">{TYPE_ICON[t.key]}</span>
                    <span className="min-w-0">
                      <span className="block font-medium">{t.label}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{t.desc}</span>
                      <span className={cn("mt-1.5 block text-[11px]", ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                        {t.multi ? `${t.min}–${t.max} ürün · tek yazı` : `ürün başına ayrı içerik · ${selected.length} AI isteği`}{!ok ? ` — şu an ${selected.length} ürün seçili` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {step === 3 && meta && (
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Dil</Label>
                  <select value={s.lang} onChange={(e) => setK("lang", e.target.value)} className={selectCls}>
                    <option value="auto">{multi ? "Hedef sitenin / ürünün dili" : "Hedef sitenin dili, yoksa ürünün dili"}</option>
                    {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}{facets.sites.some((x) => x.lang === l.code) ? " (site dili)" : ""}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Ton</Label>
                  <select value={s.tone} onChange={(e) => setK("tone", e.target.value)} className={selectCls}>
                    {CONTENT_TONES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Uzunluk</Label>
                  <div className="flex gap-1">
                    {CONTENT_LENGTHS.map((l) => <Button key={l.key} type="button" size="sm" variant={s.length === l.key ? "default" : "outline"} onClick={() => setK("length", l.key)} className="flex-1">{l.label}</Button>)}
                  </div>
                </div>
              </div>
              {multi && (
                <div className="space-y-1.5">
                  <Label>Konu / ürün türü</Label>
                  <Input value={s.topic} onChange={(e) => setK("topic", e.target.value)} placeholder="ör. laminasyon makinesi" maxLength={120} />
                  <p className="text-[11px] text-muted-foreground">{type === "roundup" ? `Başlıkta kullanılır: “${new Date().getFullYear()}'in en iyi ${selected.length} ${s.topic || "…"}” gibi. Gövdede “en iyisi / bir numara” iddiası yazılmaz; seçimler kullanım senaryosuyla anlatılır.` : "Başlık ve giriş bu konuya göre yazılır."}</p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Ek yönlendirme (isteğe bağlı)</Label>
                <textarea rows={3} maxLength={1000} className={textareaCls} value={s.guidance} onChange={(e) => setK("guidance", e.target.value)}
                  placeholder="ör. Küçük ofislere hitap et, enerji tüketimine ve sarf malzemesine değin, kısa paragraflar kullan." />
                <p className="text-[11px] text-muted-foreground">Güvenli mod kuralları her zaman geçerlidir: fiyat, indirim, “en ucuz” gibi iddialar ve verilerde olmayan özellikler yazılmaz.</p>
              </div>
              <div className="space-y-1.5">
                <Label>Hedef site(ler)</Label>
                {facets.sites.length ? (
                  <div className="flex flex-wrap gap-3 rounded-md border p-3 text-sm">
                    {facets.sites.map((x) => (
                      <label key={x.id} className="flex items-center gap-2">
                        <input type="checkbox" checked={s.sites.includes(x.id)} onChange={(e) => setK("sites", e.target.checked ? [...s.sites, x.id] : s.sites.filter((i) => i !== x.id))} />
                        {x.name}{x.lang ? <span className="text-xs text-muted-foreground">({x.lang.toUpperCase()})</span> : null}
                      </label>
                    ))}
                  </div>
                ) : <p className="text-xs text-muted-foreground">Affiliate sitesi yok — içerik yalnız panelde kaydedilir. <Link href="/affiliate/sites" className="underline">Site ekle</Link></p>}
                <p className="text-[11px] text-muted-foreground">
                  {type === "review" ? "Üretimden sonra ürünler bu sitelere gönderilir/güncellenir (inceleme sayfası sitenin dilindeki içerikle dolar)."
                    : type === "youtube" ? "YouTube paketi siteye gönderilmez; dil seçimi için kullanılır."
                    : "Önizlemeden sonra bu sitelerde WordPress yazısı olarak (taslak ya da yayında) yayınlarsınız."}
                </p>
              </div>
              {!multi && (
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={s.onlyMissing} onChange={(e) => setK("onlyMissing", e.target.checked)} /> Yalnız bu dilde içeriği olmayanlar</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={s.skipEdited} onChange={(e) => setK("skipEdited", e.target.checked)} /> Elle düzenlenmişleri atla (düzenlemeler korunur)</label>
                </div>
              )}
            </div>
          )}

          {step === 4 && meta && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p><strong>{meta.label}</strong> · {selected.length} ürün · {s.lang === "auto" ? (multi ? `dil: ${autoLang().toUpperCase()}` : "dil: site / ürün dili") : `dil: ${s.lang.toUpperCase()}`} · {CONTENT_TONES.find((t) => t.key === s.tone)?.label} · {CONTENT_LENGTHS.find((l) => l.key === s.length)?.label}</p>
                <p className="mt-1 text-xs text-muted-foreground">{multi ? "1 AI isteği; tek yazı üretilir ve düzenleyicide açılır." : `En çok ${selected.length} AI isteği (her ürün ayrı).`} Hedef: {s.sites.length ? facets.sites.filter((x) => s.sites.includes(x.id)).map((x) => x.name).join(", ") : "yalnız panel"}</p>
              </div>
              {!results.length && (
                <Button onClick={multi ? runArticle : runPerProduct} disabled={running}>
                  {running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {running ? "Üretiliyor…" : "Üret"}
                </Button>
              )}
              {running && !multi && <Button variant="outline" className="ml-2" onClick={() => { stop.current = true; }}>Durdur</Button>}
              {results.length > 0 && (
                <ul className="max-h-[50vh] divide-y overflow-auto rounded-md border">
                  {results.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      {r.ok ? <CheckCircle2 className={cn("size-4 shrink-0", r.skipped ? "text-muted-foreground" : "text-emerald-600")} /> : <AlertTriangle className="size-4 shrink-0 text-destructive" />}
                      <span className="min-w-0 flex-1 truncate">{multi ? "İçerik" : nameOf(r.id)}</span>
                      <span className={cn("shrink-0 text-xs", r.ok ? "text-muted-foreground" : "text-destructive")}>{r.msg}</span>
                      {!multi && <Link href={`/affiliate/products/${r.id}#icerik`} className="inline-flex shrink-0 items-center gap-1 text-xs text-primary underline"><Pencil className="size-3" /> Önizle / düzenle</Link>}
                    </li>
                  ))}
                </ul>
              )}
              {multi && results.length > 0 && !running && <Button onClick={() => { setResults([]); }}>Tekrar dene</Button>}
              {done && type === "review" && s.sites.length > 0 && results.some((r) => r.ok) && !pubResults.length && (
                <Button onClick={publishProducts}><Send className="size-4" /> Seçili sitelerde yayınla / güncelle ({results.filter((r) => r.ok).length} ürün × {s.sites.length} site)</Button>
              )}
              {pubResults.length > 0 && (
                <ul className="max-h-[40vh] space-y-1 overflow-auto rounded-md border p-2 text-xs">
                  {pubResults.map((r) => <li key={r.id} className={cn("flex items-start gap-1.5", !r.ok && "text-destructive")}>{r.ok ? <CheckCircle2 className="mt-0.5 size-3.5 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-3.5" />} {nameOf(r.id.split(":")[0]).slice(0, 60)} — {r.msg}</li>)}
                </ul>
              )}
              {done && !multi && (
                <div className="flex gap-2">
                  <Button variant="outline" asChild><Link href="/affiliate/contents">İçeriklere dön</Link></Button>
                  <Button variant="outline" onClick={() => { setResults([]); setPubResults([]); setStep(1); setSelected([]); }}>Yeni üretim</Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
