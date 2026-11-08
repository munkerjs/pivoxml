"use client";
// Çok ürünlü içerik (karşılaştırma / "en iyi X" / satın alma rehberi): önizle → düzenle → kaydet → sitede WordPress yazısı olarak yayınla.
// Kaydetme sunucuda aynı güvenli mod temizliğinden geçer (fiyat / "en ucuz" cümleleri, izinsiz HTML atılır).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Send, Trash2, Plus, X, RefreshCw, ExternalLink, Eye, PenLine, AlertTriangle, ArrowUp, ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { CONTENT_LANGS, disclosureFor } from "@/lib/affiliate/content";
import { affiliateKindOf } from "@/lib/affiliate/platformKind";
import {
  normalizeArticleContent, renderArticleHtml, missingOnSite, articleWordCount, ARTICLE_KIND_LABEL, defaultLabels,
  type ArticleContent, type ArticleKind, type ArticleLabels,
} from "@/lib/affiliate/articles";
import { settingsSummary, wordFit, type ArticleSettings } from "@/lib/affiliate/articleSettings";
import {
  saveAffiliateArticleAction, publishAffiliateArticleAction, unpublishAffiliateArticleAction, deleteAffiliateArticleAction, generateAffiliateArticleAction, generateArticleImagesAction,
} from "../../../actions";
import { textareaCls } from "../../../shared";
import { actionFailMsg } from "../../product/[id]/ContentEditor";
import { selectCls, fmtDateTime } from "../../../gridKit";

interface ArticleMeta { id: string; kind: ArticleKind; lang: string; productIds: string[]; edited: boolean; model: string | null; updatedAt: string; options: Record<string, unknown> }
interface Prod { id: string; title: string; image: string | null; marketplace: string }
interface Site { id: string; name: string; lang: string }
interface Pub { channelId: string; channelName: string; status: string; link: string | null; wpPostId: number | null; lastError: string | null; publishedAt: string | null }

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const PUB_LABEL: Record<string, { label: string; cls: string }> = {
  published: { label: "Yayında", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  draft: { label: "Taslak", cls: "bg-amber-500/10 text-amber-800" },
  error: { label: "Hata", cls: "bg-red-500/10 text-red-700 dark:text-red-400" },
  removed: { label: "Kaldırıldı", cls: "bg-muted text-muted-foreground" },
};
const LABEL_NAMES: Record<keyof ArticleLabels, string> = {
  table: "Karşılaştırma tablosu başlığı", specs: "Teknik özellikler başlığı", picks: "Ürün listesi başlığı", pros: "Artılar", cons: "Eksiler",
  verdict: "Sonuç başlığı", faq: "SSS başlığı", criterion: "Tablo ilk sütunu", summary: "Özet kutusu başlığı", whoFor: "Kimler için başlığı",
  notFor: "Kimler almamalı başlığı", steps: "Adımlar başlığı", materials: "Malzemeler başlığı", aiImages: "Yapay zekâ görsel notu", video: "Video başlığı", related: "İlgili yazılar başlığı",
};

export function ArticleEditor({ article, initial, products, sites, publications, wooBySite, preselectSites, settings, specs, previewVideo, videoPanel }: {
  article: ArticleMeta; initial: ArticleContent; products: Prod[]; sites: Site[]; publications: Pub[];
  wooBySite: Record<string, Record<string, number>>; preselectSites: string[];
  /** Yazının kayıtlı ayarları (önizleme bölümleri + varsayılan yayın seçenekleri). */
  settings: ArticleSettings;
  /** İlk ürünün teknik bilgileri (tek ürünlü özellik tablosu önizlemesi). */
  specs: Record<string, { name: string; value: string }[]>;
  /** Yazıya bağlı hazır video (önizlemede en altta). */
  previewVideo: { url: string; poster: string | null; title?: string } | null;
  videoPanel: React.ReactNode;
}) {
  const router = useRouter();
  const [d, setD] = React.useState<ArticleContent>(initial);
  const [saved, setSaved] = React.useState(JSON.stringify(initial));
  const dirty = JSON.stringify(d) !== saved;
  const [tab, setTab] = React.useState<"preview" | "edit">("preview");
  const [busy, setBusy] = React.useState<null | "save" | "publish" | "regen" | "delete" | string>(null);
  const livePubs = publications.filter((p) => p.status !== "removed").map((p) => p.channelId);
  const [pubSites, setPubSites] = React.useState<string[]>(preselectSites.length ? preselectSites : livePubs.length ? livePubs : settings.sites.filter((x) => sites.some((s) => s.id === x)));
  const [pubStatus, setPubStatus] = React.useState<"draft" | "publish">(settings.publishStatus);
  const [publishMissing, setPublishMissing] = React.useState(true);
  const [disclosure, setDisclosure] = React.useState(settings.disclosure);
  const [previewSite, setPreviewSite] = React.useState(pubSites[0] ?? sites[0]?.id ?? "");
  const names = React.useMemo(() => Object.fromEntries(products.map((p) => [p.id, p.title])), [products]);
  const set = <K extends keyof ArticleContent>(k: K, v: ArticleContent[K]) => setD((p) => ({ ...p, [k]: v }));
  const setItem = (i: number, patch: Partial<ArticleContent["items"][number]>) => setD((p) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const moveItem = (i: number, dir: -1 | 1) => setD((p) => {
    const items = [...p.items]; const j = i + dir;
    if (j < 0 || j >= items.length) return p;
    [items[i], items[j]] = [items[j], items[i]];
    return { ...p, items };
  });

  const disclosureText = React.useMemo(() => {
    const kinds = new Set(products.map((p) => affiliateKindOf(p.marketplace)));
    return [kinds.has("amazon") ? disclosureFor(article.lang, "amazon") : "", (kinds.has("etsy") || kinds.has("ebay")) ? disclosureFor(article.lang, "etsy") : ""].filter(Boolean).join(" ");
  }, [products, article.lang]);
  const previewHtml = React.useMemo(() => {
    const clean = normalizeArticleContent(d, article.kind, article.productIds, article.lang);
    return renderArticleHtml(clean, article.kind, {
      wooIds: wooBySite[previewSite] ?? {}, names, preview: true, disclosure: disclosure ? disclosureText : "", settings, specs, video: previewVideo,
    });
  }, [d, article, wooBySite, previewSite, names, disclosure, disclosureText, settings, specs, previewVideo]);
  const words = React.useMemo(() => articleWordCount(normalizeArticleContent(d, article.kind, article.productIds, article.lang)), [d, article]);
  const fit = wordFit(words, settings.words);
  const previewMissing = missingOnSite(article.productIds, wooBySite[previewSite] ?? {});

  const save = async (): Promise<boolean> => {
    setBusy("save");
    try {
      const r = await saveAffiliateArticleAction(article.id, d);
      if (!r.ok) { toast.error(r.error); return false; }
      const clean = r.data!;
      const changed = JSON.stringify(clean) !== JSON.stringify(normalizeArticleContent(d, article.kind, article.productIds, article.lang));
      setD(clean); setSaved(JSON.stringify(clean));
      toast.success(changed ? "Kaydedildi (güvenli mod temizliği bazı ifadeleri çıkardı)." : "Kaydedildi.");
      router.refresh();
      return true;
    } catch (e) { toast.error(actionFailMsg(e)); return false; } finally { setBusy(null); }
  };

  const publish = async () => {
    if (!pubSites.length) { toast.error("En az bir site seçin."); return; }
    if (dirty && !(await save())) return;
    setBusy("publish");
    let ok = 0;
    try {
      for (const siteId of pubSites) {
        const name = sites.find((s) => s.id === siteId)?.name ?? "site";
        const r = await publishAffiliateArticleAction(article.id, siteId, { status: pubStatus, publishMissing, disclosure });
        const res = r.ok ? r.data : undefined;
        if (res?.ok) { ok++; if (res.warning) toast.warning(`${name}: ${res.warning}`); }
        else toast.error(`${name}: ${(r.ok ? res?.error : r.error) ?? "gönderilemedi"}`);
      }
      if (ok) toast.success(`${ok} sitede ${pubStatus === "publish" ? "yayınlandı" : "taslak olarak kaydedildi"}.`);
      router.refresh();
    } catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };
  const unpublish = async (p: Pub) => {
    if (!(await confirmDialog({ text: `Yazı ${p.channelName} sitesinden kaldırılsın mı? Sitede çöpe taşınır (geri alınabilir).`, danger: true, confirmText: "Kaldır" }))) return;
    setBusy(`un:${p.channelId}`);
    try {
      const r = await unpublishAffiliateArticleAction(article.id, p.channelId);
      if (!r.ok) toast.error(r.error); else if (r.data && !r.data.ok) toast.error(r.data.error ?? "Kaldırılamadı"); else toast.success("Siteden kaldırıldı (çöpte).");
      router.refresh();
    } catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };
  const makeImages = async () => {
    if (dirty) { toast.error("Önce değişiklikleri kaydedin."); return; }
    if (!(await confirmDialog({ text: "Eksik adım görselleri ve kapak Ideogram ile üretilsin mi? Görsel başı yaklaşık 0,06 $ Ideogram hesabınızdan düşer." }))) return;
    setBusy("images");
    try {
      const r = await generateArticleImagesAction(article.id);
      if (r.ok && r.data) {
        setD(r.data.content); setSaved(JSON.stringify(r.data.content));
        toast.success(`${r.data.made} görsel üretildi${r.data.failed ? `, ${r.data.failed} görsel üretilemedi` : ""}.`);
      } else if (!r.ok) toast.error(r.error);
    } catch { toast.error("Görseller üretilemedi; sayfayı yenileyip tekrar deneyin."); }
    finally { setBusy(null); }
  };
  const regenerate = async () => {
    const force = article.edited || dirty;
    if (!(await confirmDialog({ text: `İçerik aynı ürünler ve ayarlarla yeniden üretilsin mi? 1 AI isteği harcar.${force ? " Elle yaptığınız düzenlemeler SİLİNİR." : ""}`, danger: force, confirmText: "Yeniden üret" }))) return;
    setBusy("regen");
    try {
      const r = await generateAffiliateArticleAction({ id: article.id, kind: article.kind, lang: article.lang, productIds: article.productIds, options: article.options, force: true });
      const res = r.ok ? r.data : undefined;
      if (res?.ok) { toast.success("Yeniden üretildi."); window.location.reload(); }
      else toast.error((r.ok ? res?.error : r.error) ?? "Üretilemedi");
    } catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };
  const remove = async () => {
    const live = publications.filter((p) => p.status !== "removed" && p.wpPostId).length;
    if (!(await confirmDialog({ text: `İçerik silinsin mi?${live ? ` ${live} sitedeki yazı önce sitede çöpe atılır.` : ""}`, danger: true, confirmText: "Sil" }))) return;
    setBusy("delete");
    try {
      const r = await deleteAffiliateArticleAction(article.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Silindi."); router.push("/affiliate/contents");
    } catch (e) { toast.error(actionFailMsg(e)); } finally { setBusy(null); }
  };

  const cmp = d.comparison;
  const setCmp = (c: ArticleContent["comparison"]) => set("comparison", c);

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{ARTICLE_KIND_LABEL[article.kind]}</Badge>
          <Badge variant="secondary">{CONTENT_LANGS.find((l) => l.code === article.lang)?.label ?? article.lang}</Badge>
          {article.edited && <span className="flex items-center gap-1 text-xs text-muted-foreground"><PenLine className="size-3.5" /> Elle düzenlendi</span>}
          <span className={cn("rounded px-1.5 py-0.5 text-xs tabular-nums", fit === "ok" ? "bg-muted" : "bg-amber-500/10 text-amber-800 dark:text-amber-300")}
            title={fit === "short" ? "Hedefin belirgin altında; yeniden üretebilir ya da elle genişletebilirsiniz." : fit === "long" ? "Hedefin belirgin üstünde." : "Hedefe uygun."}>
            {words.toLocaleString("tr-TR")} / {settings.words.toLocaleString("tr-TR")} kelime
          </span>
          <span className="text-xs text-muted-foreground">{article.model ? `${article.model} · ` : ""}{fmtDateTime(article.updatedAt)}</span>
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant={tab === "preview" ? "default" : "outline"} onClick={() => setTab("preview")}><Eye className="size-4" /> Önizleme</Button>
            <Button size="sm" variant={tab === "edit" ? "default" : "outline"} onClick={() => setTab("edit")}><PenLine className="size-4" /> Düzenle</Button>
          </div>
          <p className="basis-full text-[11px] text-muted-foreground">Ayarlar: {settingsSummary(settings)}. “Yeniden üret” bu ayarlarla yazar; farklı ayar için Yeni Üret.</p>
        </div>

        {tab === "preview" ? (
          <Card>
            <CardContent className="space-y-3 py-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                Önizleme sitesi:
                <select value={previewSite} onChange={(e) => setPreviewSite(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-xs">
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  {!sites.length && <option value="">(site yok)</option>}
                </select>
                {previewMissing.length > 0 && <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400"><AlertTriangle className="size-3.5" /> {previewMissing.length} ürün bu sitede yayında değil (yayında “eksikleri önce yayınla” ile gönderilebilir)</span>}
              </div>
              <h1 className="text-2xl font-semibold">{d.title}</h1>
              <div className="prose prose-sm max-w-none dark:prose-invert [&_.pa-preview-box]:my-3 [&_.pa-preview-box]:rounded-lg [&_.pa-preview-box]:border [&_.pa-preview-box]:border-dashed [&_.pa-preview-box]:bg-muted/40 [&_.pa-preview-box]:p-3 [&_.pa-preview-box]:text-xs [&_.pa-preview-missing]:border-amber-500/60 [&_.pa-preview-missing]:text-amber-800 [&_table]:w-full [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_th]:text-left"
                dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <Card><CardContent className="space-y-3 py-4">
              <div className="space-y-1.5"><Label>Başlık</Label><Input value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={120} /></div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5"><Label>SEO başlığı <span className="text-muted-foreground">({d.seoTitle.length}/60)</span></Label><Input value={d.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} maxLength={70} /></div>
                <div className="space-y-1.5"><Label>Kısa ad (slug)</Label><Input value={d.slug} onChange={(e) => set("slug", e.target.value)} className="font-mono" /></div>
              </div>
              <div className="space-y-1.5"><Label>Meta açıklama <span className="text-muted-foreground">({d.metaDescription.length}/155)</span></Label><textarea rows={2} className={textareaCls} value={d.metaDescription} onChange={(e) => set("metaDescription", e.target.value)} maxLength={170} /></div>
              <div className="space-y-1.5"><Label>Giriş (HTML: p, strong, em, ul, li)</Label><textarea rows={5} className={cn(textareaCls, "font-mono text-xs")} value={d.intro} onChange={(e) => set("intro", e.target.value)} /></div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5"><Label>Özet kutusu (her satır bir madde)</Label><textarea rows={4} className={textareaCls} value={d.summary.join("\n")} onChange={(e) => set("summary", lines(e.target.value))} /></div>
                <div className="space-y-1.5"><Label>Kapanış cümlesi (CTA)</Label><textarea rows={4} className={textareaCls} value={d.cta} maxLength={300} onChange={(e) => set("cta", e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Kimler için (her satır bir madde)</Label><textarea rows={3} className={textareaCls} value={d.whoFor.for.join("\n")} onChange={(e) => set("whoFor", { ...d.whoFor, for: lines(e.target.value) })} /></div>
                <div className="space-y-1.5"><Label>Kimler başka seçeneğe bakmalı (her satır bir madde)</Label><textarea rows={3} className={textareaCls} value={d.whoFor.notFor.join("\n")} onChange={(e) => set("whoFor", { ...d.whoFor, notFor: lines(e.target.value) })} /></div>
              </div>
              {(article.kind === "howto" || d.steps.length > 0) && (
                <div className="space-y-1.5">
                  <Label>Adımlar (her satır: başlık | açıklama)</Label>
                  <textarea rows={6} className={textareaCls} value={d.steps.map((s) => `${s.title} | ${s.text}`).join("\n")}
                    onChange={(e) => set("steps", lines(e.target.value).map((l, i) => { const [t, ...rest] = l.split("|"); return { ...d.steps[i], title: t.trim(), text: rest.join("|").trim() }; }))} />
                </div>
              )}
            </CardContent></Card>

            {cmp && (
              <Card><CardContent className="space-y-3 py-4">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">Karşılaştırma tablosu</h3>
                  <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => setCmp({ criteria: [...cmp.criteria, ""], rows: cmp.rows.map((r) => ({ ...r, values: [...r.values, "—"] })) })}><Plus className="size-3.5" /> Ölçüt</Button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr><th className="p-1 text-left">Ölçüt</th>{cmp.rows.map((r) => <th key={r.productId} className="p-1 text-left">{names[r.productId] ?? "—"}</th>)}<th /></tr></thead>
                    <tbody>
                      {cmp.criteria.map((c, i) => (
                        <tr key={i}>
                          <td className="p-1"><Input className="h-8 text-xs" value={c} onChange={(e) => setCmp({ ...cmp, criteria: cmp.criteria.map((x, j) => (j === i ? e.target.value : x)) })} /></td>
                          {cmp.rows.map((r, ri) => (
                            <td key={r.productId} className="p-1"><Input className="h-8 text-xs" value={r.values[i] ?? ""} onChange={(e) => setCmp({ ...cmp, rows: cmp.rows.map((rr, rj) => (rj === ri ? { ...rr, values: rr.values.map((v, vj) => (vj === i ? e.target.value : v)) } : rr)) })} /></td>
                          ))}
                          <td className="p-1"><Button size="sm" variant="ghost" className="h-7" onClick={() => setCmp({ criteria: cmp.criteria.filter((_, j) => j !== i), rows: cmp.rows.map((r) => ({ ...r, values: r.values.filter((_, j) => j !== i) })) })}><X className="size-3.5" /></Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-muted-foreground">Değerler yalnız ürün verisinden; bilinmeyeni “—” bırakın. Fiyat yazmayın (kaydedince silinir).</p>
              </CardContent></Card>
            )}

            {d.items.map((it, i) => (
              <Card key={it.productId}><CardContent className="space-y-3 py-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{article.kind === "roundup" ? `${i + 1}. sıra · ` : ""}{names[it.productId] ?? "Ürün"}</span>
                  <Link href={`/affiliate/products/${it.productId}`} className="text-xs text-primary underline">ürün</Link>
                  <div className="ml-auto flex">
                    <Button size="sm" variant="ghost" className="h-7" disabled={i === 0} onClick={() => moveItem(i, -1)} title="Yukarı"><ArrowUp className="size-3.5" /></Button>
                    <Button size="sm" variant="ghost" className="h-7" disabled={i === d.items.length - 1} onClick={() => moveItem(i, 1)} title="Aşağı"><ArrowDown className="size-3.5" /></Button>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                  <div className="space-y-1.5"><Label>Bölüm başlığı</Label><Input value={it.heading} onChange={(e) => setItem(i, { heading: e.target.value })} /></div>
                  <div className="space-y-1.5"><Label>Kime uygun (rozet)</Label><Input value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} /></div>
                </div>
                <div className="space-y-1.5"><Label>Değerlendirme</Label><textarea rows={4} className={textareaCls} value={it.summary} onChange={(e) => setItem(i, { summary: e.target.value })} /></div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1.5"><Label>Artılar (her satır bir madde)</Label><textarea rows={4} className={textareaCls} value={it.pros.join("\n")} onChange={(e) => setItem(i, { pros: lines(e.target.value) })} /></div>
                  <div className="space-y-1.5"><Label>Eksiler (her satır bir madde)</Label><textarea rows={4} className={textareaCls} value={it.cons.join("\n")} onChange={(e) => setItem(i, { cons: lines(e.target.value) })} /></div>
                </div>
              </CardContent></Card>
            ))}

            <Card><CardContent className="space-y-3 py-4">
              <div className="space-y-1.5"><Label>{article.kind === "guide" ? "Rehber bölümleri" : "Ek bölümler"} (HTML: h2, h3, p, ul, ol, li, strong, em)</Label><textarea rows={10} className={cn(textareaCls, "font-mono text-xs")} value={d.bodyHtml} onChange={(e) => set("bodyHtml", e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Sonuç / karar</Label><textarea rows={4} className={textareaCls} value={d.verdict} onChange={(e) => set("verdict", e.target.value)} /></div>
            </CardContent></Card>

            <Card><CardContent className="space-y-3 py-4">
              <div className="flex items-center"><h3 className="text-sm font-semibold">Sık sorulan sorular</h3>
                <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => set("faq", [...d.faq, { q: "", a: "" }])}><Plus className="size-3.5" /> Soru</Button></div>
              {d.faq.map((q, i) => (
                <div key={i} className="grid gap-2 md:grid-cols-[1fr_1.5fr_auto]">
                  <Input value={q.q} placeholder="Soru" onChange={(e) => set("faq", d.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                  <Input value={q.a} placeholder="Cevap" onChange={(e) => set("faq", d.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                  <Button size="sm" variant="ghost" onClick={() => set("faq", d.faq.filter((_, j) => j !== i))}><X className="size-4" /></Button>
                </div>
              ))}
            </CardContent></Card>

            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">Bölüm başlıkları (yazının dilinde)</summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {(Object.keys(LABEL_NAMES) as (keyof ArticleLabels)[]).map((k) => (
                  <div key={k} className="space-y-1.5"><Label className="text-xs">{LABEL_NAMES[k]}</Label>
                    <Input value={d.labels[k]} placeholder={defaultLabels(article.lang)[k]} onChange={(e) => set("labels", { ...d.labels, [k]: e.target.value })} /></div>
                ))}
              </div>
            </details>
          </div>
        )}
        {videoPanel}
      </div>

      {/* Sağ panel: kaydet + yayınla */}
      <div className="space-y-4">
        <Card><CardContent className="space-y-2 py-4">
          <Button className="w-full" onClick={save} disabled={!!busy || !dirty}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {dirty ? "Kaydet" : "Kaydedildi"}</Button>
          <div className="flex gap-2">
            {article.kind === "project" && <Button variant="outline" size="sm" className="flex-1" onClick={makeImages} disabled={!!busy} title="Eksik adım görsellerini ve kapağı üretir; ücret Ideogram hesabınızdan düşer (görsel başı yaklaşık 0,06 $).">{busy === "images" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Ideogram görselleri</Button>}
            <Button variant="outline" size="sm" className="flex-1" onClick={regenerate} disabled={!!busy}>{busy === "regen" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden üret</Button>
            <Button variant="outline" size="sm" className="text-destructive" onClick={remove} disabled={!!busy}><Trash2 className="size-4" /></Button>
          </div>
          <div className="pt-2 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Ürünler ({products.length})</p>
            <ul className="mt-1 space-y-0.5">{products.map((p) => <li key={p.id} className="truncate"><Link href={`/affiliate/products/${p.id}`} className="hover:underline">{p.title}</Link></li>)}</ul>
          </div>
        </CardContent></Card>

        <Card><CardContent className="space-y-3 py-4">
          <h3 className="text-sm font-semibold">Sitede yayınla (WordPress yazısı)</h3>
          {sites.length ? (
            <>
              <div className="space-y-1.5">
                {sites.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={pubSites.includes(s.id)} onChange={(e) => setPubSites((c) => (e.target.checked ? [...c, s.id] : c.filter((x) => x !== s.id)))} />
                    {s.name}{s.lang && s.lang !== article.lang ? <span className="text-[11px] text-amber-700 dark:text-amber-400">(site dili {s.lang.toUpperCase()})</span> : null}
                  </label>
                ))}
              </div>
              <select value={pubStatus} onChange={(e) => setPubStatus(e.target.value as "draft" | "publish")} className={selectCls}>
                <option value="draft">Taslak olarak gönder</option><option value="publish">Hemen yayınla</option>
              </select>
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={publishMissing} onChange={(e) => setPublishMissing(e.target.checked)} /> Sitede olmayan ürünleri önce ürün sayfası olarak yayınla (ürün kutuları ve tablo için gerekli)</label>
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={disclosure} onChange={(e) => setDisclosure(e.target.checked)} /> Yazının başına ortaklık bildirimi ekle</label>
              <Button className="w-full" onClick={publish} disabled={!!busy || !pubSites.length}>{busy === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {dirty ? "Kaydet ve gönder" : "Gönder"}</Button>
            </>
          ) : <p className="text-xs text-muted-foreground">Affiliate sitesi yok. <Link href="/affiliate/sites" className="underline">Site ekle</Link></p>}
          {publications.length > 0 && (
            <ul className="space-y-2 border-t pt-3">
              {publications.map((p) => {
                const st = PUB_LABEL[p.status] ?? PUB_LABEL.error;
                return (
                  <li key={p.channelId} className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{p.channelName}</span>
                      <Badge variant="secondary" className={st.cls}>{st.label}</Badge>
                      {p.link && p.status !== "removed" && <a href={p.link} target="_blank" rel="noopener noreferrer" className="text-primary" title="Sitede aç"><ExternalLink className="size-3.5" /></a>}
                      {p.status !== "removed" && p.wpPostId && <Button size="sm" variant="ghost" className="ml-auto h-6 px-1.5 text-destructive" disabled={!!busy} onClick={() => unpublish(p)} title="Siteden kaldır">{busy === `un:${p.channelId}` ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}</Button>}
                    </div>
                    {p.publishedAt && <div className="text-muted-foreground">{fmtDateTime(p.publishedAt)}</div>}
                    {p.lastError && <div className="text-amber-700 dark:text-amber-400">{p.lastError}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent></Card>
      </div>
    </div>
  );
}
