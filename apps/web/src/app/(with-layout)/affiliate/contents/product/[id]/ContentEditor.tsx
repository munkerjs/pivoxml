"use client";
// İçerikler > Ürün içerikleri: ürün başına içerikler (affiliate_contents) — "Ürün sayfası içeriği" (sitedeki inceleme SAYFASI) ve
// "YouTube senaryosu". Önizle / elle düzenle / yeniden üret / sil. (2026-11-04'ten beri ürün detayında üretim YOK; tek yer İçerikler.)
// Sunucu eylemi ağ/zaman aşımıyla düşerse kullanıcı uyarılır (eskiden sessizce hiçbir şey olmuyordu).
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, Save, Copy, Trash2, Plus, X, PenLine } from "lucide-react";
import type { AffiliateContentRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONTENT_LANGS, sanitizeReviewHtml, type PageContent, type YoutubeContent } from "@/lib/affiliate/content";
import { countWords } from "@/lib/affiliate/articleSettings";
import { generateAffiliateContentAction, saveAffiliateContentAction, deleteAffiliateContentAction } from "../../../actions";
import { textareaCls } from "../../../shared";

type Kind = "page" | "youtube";
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
/** Sunucu eylemi istisnası (zaman aşımı / bağlantı / eski sürüm sekmesi): kullanıcıya anlaşılır metin. */
export const actionFailMsg = (e: unknown) =>
  /Server Action|deployment/i.test(String((e as Error)?.message ?? "")) ? "Panel güncellendi; sayfayı yenileyip tekrar deneyin."
    : "Sunucuya ulaşılamadı ya da yanıt çok uzun sürdü. İçerik arka planda üretilmiş olabilir — birkaç dakika sonra sayfayı yenileyin.";

export function ContentEditor({ productId, defaultLang, contents, initialKind, initialLang }: {
  productId: string; defaultLang: string; contents: AffiliateContentRow[]; initialKind?: Kind; initialLang?: string;
}) {
  const router = useRouter();
  const langs = [...new Set([initialLang ?? defaultLang, defaultLang, ...contents.map((c) => c.lang)])];
  const [lang, setLang] = React.useState(langs[0]);
  const [kind, setKind] = React.useState<Kind>(initialKind ?? "page");
  const [busy, setBusy] = React.useState<null | "gen" | "save" | "del">(null);
  const row = contents.find((c) => c.lang === lang && c.kind === kind) ?? null;

  const generate = async (force = false): Promise<void> => {
    setBusy("gen");
    try {
      const r = await generateAffiliateContentAction(productId, lang, kind, force);
      if (!r.ok) { toast.error(r.error); return; }
      if (r.data?.needsForce) {
        if (window.confirm(`${r.data.error} Yine de yeniden üretilsin mi?`)) { setBusy(null); return generate(true); }
        return;
      }
      if (!r.data?.ok) { toast.error(r.data?.error ?? "Üretilemedi"); return; }
      toast.success(`İçerik üretildi${r.data.words ? ` (${r.data.words.toLocaleString("tr-TR")} kelime)` : ""}.`);
      router.refresh();
    } catch (e) {
      toast.error(actionFailMsg(e));
    } finally { setBusy(null); }
  };

  const remove = async () => {
    if (!window.confirm("Bu içerik silinsin mi?")) return;
    setBusy("del");
    try { const r = await deleteAffiliateContentAction(productId, lang, kind); if (!r.ok) toast.error(r.error); else router.refresh(); }
    catch (e) { toast.error(actionFailMsg(e)); }
    finally { setBusy(null); }
  };

  return (
    <Card id="icerik">
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Ürün içerikleri</h3>
          <div className="flex gap-1">
            {(["page", "youtube"] as Kind[]).map((k) => (
              <Button key={k} size="sm" variant={kind === k ? "default" : "outline"} className="h-7 text-xs" onClick={() => setKind(k)}>{k === "page" ? "Ürün sayfası içeriği" : "YouTube senaryosu"}</Button>
            ))}
          </div>
          <select value={lang} onChange={(e) => setLang(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
            {CONTENT_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}{contents.some((c) => c.lang === l.code) ? " ✓" : ""}</option>)}
          </select>
          {row?.edited && <span className="flex items-center gap-1 text-xs text-muted-foreground"><PenLine className="size-3.5" /> Elle düzenlendi</span>}
          <div className="ml-auto flex gap-2">
            {row && <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={remove} disabled={!!busy}><Trash2 className="size-4" /></Button>}
            <Button size="sm" onClick={() => generate()} disabled={!!busy}>
              {busy === "gen" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {row ? "Yeniden üret" : "Üret"}
            </Button>
          </div>
        </div>
        {busy === "gen" && <p className="text-xs text-muted-foreground">Yapay zekâ yazıyor; uzun inceleme metni 30–90 saniye sürebilir.</p>}
        {!row && busy !== "gen" && (
          <p className="text-sm text-muted-foreground">
            Bu dilde {kind === "page" ? "ürün sayfası içeriği" : "YouTube senaryosu"} yok. “Üret” ile platformun AI özeti, seçili yorumlar ve ürün bilgilerinden özgün içerik yazılır
            (ayrıntılı ayarlar ve blog yazısı için İçerikler &gt; Yeni Üret).
            {kind === "page" ? " Ürün siteye gönderildiğinde (sitenin dili buysa) inceleme sayfası bu içerikle dolar." : ""}
          </p>
        )}
        {row && kind === "page" && <PageForm key={row.id + row.updatedAt.toString()} productId={productId} lang={lang} initial={row.data as unknown as PageContent} onSaved={() => router.refresh()} />}
        {row && kind === "youtube" && <YoutubeView data={row.data as unknown as YoutubeContent} />}
      </CardContent>
    </Card>
  );
}

function PageForm({ productId, lang, initial, onSaved }: { productId: string; lang: string; initial: PageContent; onSaved: () => void }) {
  const [c, setC] = React.useState<PageContent>(initial);
  const [txt, setTxt] = React.useState({ bestFor: initial.bestFor.join(", "), pros: initial.pros.join("\n"), cons: initial.cons.join("\n") });
  const [preview, setPreview] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const u = (p: Partial<PageContent>) => setC((x) => ({ ...x, ...p }));

  const save = async () => {
    setSaving(true);
    try {
      const data: PageContent = { ...c, bestFor: txt.bestFor.split(",").map((s) => s.trim()).filter(Boolean), pros: lines(txt.pros), cons: lines(txt.cons) };
      const r = await saveAffiliateContentAction(productId, lang, "page", data);
      if (!r.ok) toast.error(r.error); else { toast.success("Kaydedildi. Siteye yansıması için ürünü sitede güncelleyin."); onSaved(); }
    } catch (e) { toast.error(actionFailMsg(e)); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ürün adı (sitede)"><Input value={c.name} onChange={(e) => u({ name: e.target.value })} /></Field>
        <Field label={`SEO başlığı (${c.seoTitle.length}/60)`}><Input value={c.seoTitle} onChange={(e) => u({ seoTitle: e.target.value })} /></Field>
        <Field label={`Meta açıklama (${c.metaDescription.length}/155)`} wide><Input value={c.metaDescription} onChange={(e) => u({ metaDescription: e.target.value })} /></Field>
        <Field label="Karar özeti" wide><textarea rows={3} className={textareaCls} value={c.verdict} onChange={(e) => u({ verdict: e.target.value })} /></Field>
        <Field label="Kimler için (virgülle)" wide><Input value={txt.bestFor} onChange={(e) => setTxt((t) => ({ ...t, bestFor: e.target.value }))} /></Field>
        <Field label="Artılar (her satıra bir)"><textarea rows={5} className={textareaCls} value={txt.pros} onChange={(e) => setTxt((t) => ({ ...t, pros: e.target.value }))} /></Field>
        <Field label="Eksiler (her satıra bir)"><textarea rows={5} className={textareaCls} value={txt.cons} onChange={(e) => setTxt((t) => ({ ...t, cons: e.target.value }))} /></Field>
      </div>

      <div className="space-y-2">
        <Label>Öne çıkanlar</Label>
        {c.highlights.map((h, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[180px_140px_minmax(0,1fr)_auto]">
            <Input value={h.title} onChange={(e) => u({ highlights: c.highlights.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} placeholder="Başlık" />
            <select value={h.tone} onChange={(e) => u({ highlights: c.highlights.map((x, j) => (j === i ? { ...x, tone: e.target.value as typeof h.tone } : x)) })} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="positive">Olumlu</option><option value="mixed">Karışık</option><option value="negative">Olumsuz</option>
            </select>
            <Input value={h.text} onChange={(e) => u({ highlights: c.highlights.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} placeholder="Kısa açıklama" />
            <Button variant="ghost" size="sm" onClick={() => u({ highlights: c.highlights.filter((_, j) => j !== i) })} aria-label="Kaldır"><X className="size-4" /></Button>
          </div>
        ))}
        {c.highlights.length < 8 && <Button variant="outline" size="sm" onClick={() => u({ highlights: [...c.highlights, { title: "", tone: "positive", text: "" }] })}><Plus className="size-4" /> Ekle</Button>}
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Label>İnceleme yazısı</Label>
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPreview((p) => !p)}>{preview ? "HTML düzenle" : "Önizle"}</Button>
          <span className="text-xs text-muted-foreground">{countWords(c.reviewHtml).toLocaleString("tr-TR")} kelime</span>
        </div>
        {preview
          ? <div className="max-h-[420px] overflow-auto rounded-md border p-4 text-sm leading-relaxed [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-2" dangerouslySetInnerHTML={{ __html: sanitizeReviewHtml(c.reviewHtml) }} />
          : <textarea rows={14} className={`${textareaCls} font-mono text-xs`} value={c.reviewHtml} onChange={(e) => u({ reviewHtml: e.target.value })} />}
        <p className="text-[11px] text-muted-foreground">İzinli etiketler: h2, h3, p, ul, ol, li, strong, em. Kaydederken fiyat ve “en ucuz” gibi ifadeler içeren cümleler otomatik çıkarılır.</p>
      </div>

      <div className="space-y-2">
        <Label>Sık sorulan sorular</Label>
        {c.faq.map((f, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
            <Input value={f.q} onChange={(e) => u({ faq: c.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} placeholder="Soru" />
            <Input value={f.a} onChange={(e) => u({ faq: c.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} placeholder="Cevap" />
            <Button variant="ghost" size="sm" onClick={() => u({ faq: c.faq.filter((_, j) => j !== i) })} aria-label="Kaldır"><X className="size-4" /></Button>
          </div>
        ))}
        {c.faq.length < 10 && <Button variant="outline" size="sm" onClick={() => u({ faq: [...c.faq, { q: "", a: "" }] })}><Plus className="size-4" /> Soru ekle</Button>}
      </div>

      <div className="flex justify-end"><Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button></div>
    </div>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}><Label>{label}</Label>{children}</div>;
}

export function YoutubeView({ data }: { data: YoutubeContent }) {
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); toast.success("Kopyalandı."); } catch { toast.error("Kopyalanamadı."); } };
  const script = data.script.map((s) => `[${s.section}]\n${s.voiceover}${s.onScreen ? `\n(Ekranda: ${s.onScreen})` : ""}${s.visual ? `\n(Görüntü: ${s.visual})` : ""}`).join("\n\n");
  const voice = data.script.map((s) => s.voiceover).join("\n\n");
  const words = voice.split(/\s+/).filter(Boolean).length;
  const Block = ({ title, text, mono }: { title: string; text: string; mono?: boolean }) => (
    <div className="space-y-1">
      <div className="flex items-center gap-2"><Label>{title}</Label><Button variant="ghost" size="sm" className="h-7" onClick={() => copy(text)}><Copy className="size-3.5" /></Button></div>
      <pre className={`max-h-72 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-xs ${mono ? "font-mono" : "font-sans"}`}>{text}</pre>
    </div>
  );
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Seslendirme ≈ {words} kelime (~{Math.max(1, Math.round(words / 150))} dk). Metinleri kopyalayıp kullanabilirsiniz; AI video ilgili “Video” bölümünden ya da Yeni Üret’te yazıyla birlikte üretilir. YouTube&apos;a otomatik yükleme yoktur.</p>
      <Block title="Başlık" text={data.title} />
      <Block title="Kapak yazısı" text={data.thumbnailText} />
      <Block title="Açıklama" text={data.description + (data.chapters.length ? "\n\n" + data.chapters.map((c) => `${c.time} ${c.title}`).join("\n") : "")} />
      <Block title="Etiketler" text={data.tags.join(", ")} />
      <Block title="Sabit yorum" text={data.pinnedComment} />
      <Block title="Seslendirme metni (yalnız konuşma)" text={voice} />
      <Block title="Çekim senaryosu (bölüm · ekran yazısı · görüntü)" text={script} mono />
    </div>
  );
}
