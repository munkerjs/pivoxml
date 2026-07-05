"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Sparkles, ChevronUp, ChevronDown, X, ImagePlus, Wand2, ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { RichEditor } from "@/components/ui/RichEditor";
import { Accordion } from "@/components/ui/Accordion";
import { SearchSelect } from "@/components/ui/SearchSelect";
import {
  getWpPost, saveWpPost, listWpCategories, listWpTags, getBlogSeoPlugin, generateBlogSeo,
  generateBlogTitles, generateBlogOutline, generateBlogContent, generateFullPost,
  type WpTerm, type OutlineItem,
} from "../blogActions";
import { listChannelProductLinks } from "../blogPlanActions";
import { ImagePicker, type UploadedImage } from "./ImagePicker";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const ta = "min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
type SeoPlugin = "rankmath" | "seopress" | null;
const SEO_LABEL: Record<"rankmath" | "seopress", string> = { rankmath: "Rank Math", seopress: "SEOPress" };

type S = {
  id?: number; title: string; content: string; excerpt: string; status: string;
  categoryIds: number[]; tagIds: number[];
  featuredMediaId: number; featuredImageUrl: string | null; uploadedMediaIds: number[];
  seoTitle: string; seoDescription: string; focusKeyword: string;
  topic: string; productId: string; productName: string; productUrl: string;
};
const EMPTY: S = { title: "", content: "", excerpt: "", status: "draft", categoryIds: [], tagIds: [], featuredMediaId: 0, featuredImageUrl: null, uploadedMediaIds: [], seoTitle: "", seoDescription: "", focusKeyword: "", topic: "", productId: "", productName: "", productUrl: "" };

export function ComposeEditor({ channelId, postId }: { channelId: string; postId?: number }) {
  const router = useRouter();
  const [ready, setReady] = React.useState(false);
  const [cats, setCats] = React.useState<WpTerm[]>([]);
  const [tags, setTags] = React.useState<WpTerm[]>([]);
  const [products, setProducts] = React.useState<{ id: string; name: string; url: string }[]>([]);
  const [seoPlugin, setSeoPlugin] = React.useState<SeoPlugin>(null);
  const [s, setS] = React.useState<S>(EMPTY);
  const set = <K extends keyof S>(k: K, v: S[K]) => setS((p) => ({ ...p, [k]: v }));

  const [outline, setOutline] = React.useState<OutlineItem[]>([]);
  const [titles, setTitles] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState<"" | "auto" | "titles" | "outline" | "content" | "seo" | "save">("");
  const [inject, setInject] = React.useState<{ html?: string; nonce: number }>({ nonce: 0 });
  const [injectImg, setInjectImg] = React.useState<{ src: string; alt: string; nonce: number }>({ src: "", alt: "", nonce: 0 });
  const [picker, setPicker] = React.useState<null | "featured" | "content">(null);
  const [editorKey, setEditorKey] = React.useState(0); // RichEditor'ü tam-otomatik sonrası yeniden mount et
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    (async () => {
      const [c, t, sp, pr] = await Promise.all([
        listWpCategories(channelId), listWpTags(channelId), getBlogSeoPlugin(channelId), listChannelProductLinks(channelId),
      ]);
      if (c.ok) setCats(c.items ?? []);
      if (t.ok) setTags(t.items ?? []);
      setSeoPlugin(sp.plugin);
      if (pr.ok) setProducts(pr.items ?? []);
      if (postId) {
        const r = await getWpPost(channelId, postId);
        if (r.ok && r.item) setS((p) => ({ ...p, id: r.item!.id, title: r.item!.title, content: r.item!.content, excerpt: r.item!.excerpt, status: r.item!.status, categoryIds: r.item!.categoryIds, tagIds: r.item!.tagIds, featuredMediaId: r.item!.featuredMediaId, featuredImageUrl: r.item!.featuredImageUrl, seoTitle: r.item!.seoTitle, seoDescription: r.item!.seoDescription, focusKeyword: r.item!.focusKeyword }));
        else toast.error(r.error ?? "Yazı alınamadı");
      }
      setReady(true);
    })();
  }, [channelId, postId]);

  const back = () => router.push(`/channels/${channelId}?tab=blog`);

  // ————— Ürün seçici —————
  const pickProduct = (id: string) => {
    const p = products.find((x) => x.id === id);
    setS((st) => ({ ...st, productId: id, productName: p ? p.name : st.productName, productUrl: p ? p.url : st.productUrl }));
  };

  // ————— AI: tam otomatik —————
  const genAuto = async () => {
    if (!s.topic.trim()) return toast.error("Önce konu girin.");
    setBusy("auto");
    const r = await generateFullPost(channelId, s.topic, { productName: s.productName, productUrl: s.productUrl });
    setBusy("");
    if (!r.ok || !r.post) return toast.error(r.error ?? "Üretilemedi");
    const post = r.post;
    setOutline(post.outline);
    setS((st) => ({ ...st, title: post.title, excerpt: post.excerpt, seoTitle: post.seo.seoTitle, seoDescription: post.seo.seoDescription, focusKeyword: post.seo.focusKeyword }));
    setInject({ html: post.content, nonce: Date.now() });
    setEditorKey((k) => k + 1);
    if (post.duplicate) toast.warning("Uyarı: üretilen başlık mevcut bir başlığa benziyor.");
    else toast.success("İçerik otomatik üretildi");
  };

  // ————— AI: manuel adımlar —————
  const genTitles = async () => { setBusy("titles"); const r = await generateBlogTitles(channelId, s.topic, s.productName); setBusy(""); if (r.ok) setTitles(r.titles ?? []); else toast.error(r.error ?? "Hata"); };
  const genOutline = async () => { setBusy("outline"); const r = await generateBlogOutline(s.topic, s.title, s.productName); setBusy(""); if (r.ok) setOutline(r.outline ?? []); else toast.error(r.error ?? "Hata"); };
  const genContent = async () => {
    if (!outline.length) return toast.error("Önce outline üretin/ekleyin.");
    setBusy("content");
    const r = await generateBlogContent(s.topic, s.title, outline, s.productName, s.productUrl);
    setBusy("");
    if (r.ok && r.html) { setInject({ html: r.html, nonce: Date.now() }); setEditorKey((k) => k + 1); } else toast.error(r.error ?? "Hata");
  };
  const genSeo = async () => {
    if (!s.title.trim()) return toast.error("Önce başlık girin/seçin.");
    const fd = formRef.current ? new FormData(formRef.current) : null;
    const content = fd ? String(fd.get("content") ?? "") : s.content;
    setBusy("seo");
    const r = await generateBlogSeo(channelId, s.title, s.topic, content);
    setBusy("");
    if (r.ok && r.seo) setS((st) => ({ ...st, seoTitle: r.seo!.seoTitle, seoDescription: r.seo!.seoDescription, focusKeyword: r.seo!.focusKeyword }));
    else toast.error(r.error ?? "SEO üretilemedi");
  };

  const addOutline = () => setOutline((o) => [...o, { level: "h2", heading: "" }]);
  const moveOutline = (i: number, d: -1 | 1) => setOutline((o) => { const n = [...o]; const j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n; });

  // ————— Görsel —————
  const onUploaded = (img: UploadedImage) => {
    const mode = picker;
    setS((st) => ({ ...st, uploadedMediaIds: [...st.uploadedMediaIds, img.mediaId] }));
    if (mode === "featured") { setS((st) => ({ ...st, featuredMediaId: img.mediaId, featuredImageUrl: img.sourceUrl })); toast.success("Öne çıkan görsel ayarlandı"); }
    else { setInjectImg({ src: img.sourceUrl, alt: img.alt, nonce: Date.now() }); toast.success("Görsel içeriğe eklendi"); }
  };

  const save = async () => {
    if (!s.title.trim()) return toast.error("Başlık zorunlu.");
    const fd = formRef.current ? new FormData(formRef.current) : null;
    const content = fd ? String(fd.get("content") ?? "") : s.content;
    const categoryIds = fd ? fd.getAll("categoryIds").map(Number) : s.categoryIds;
    const tagIds = fd ? fd.getAll("tagIds").map(Number) : s.tagIds;
    setBusy("save");
    const r = await saveWpPost(channelId, { id: s.id, title: s.title, content, excerpt: s.excerpt, status: s.status, categoryIds, tagIds, featuredMediaId: s.featuredMediaId, attachMediaIds: s.uploadedMediaIds, seoTitle: s.seoTitle, seoDescription: s.seoDescription, focusKeyword: s.focusKeyword });
    setBusy("");
    if (r.ok) { toast.success(s.id ? "Yazı güncellendi" : "Yazı oluşturuldu"); back(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  if (!ready) return <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  const sourceInputs = (
    <div className="space-y-3">
      <Field label="Konu"><Input value={s.topic} onChange={(e) => set("topic", e.target.value)} placeholder="Pencere kenarı boşluğu nasıl kapatılır" /></Field>
      <div className="space-y-1.5">
        <Label>Ürün (katalogdan)</Label>
        <SearchSelect value={s.productId} onChange={pickProduct} options={products.map((p) => ({ value: p.id, label: p.name }))} placeholder="Ürün seç (opsiyonel)…" allLabel="— Ürün yok —" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Ürün Adı (elle)"><Input value={s.productName} onChange={(e) => setS((st) => ({ ...st, productName: e.target.value, productId: "" }))} placeholder="Sista Silikon" /></Field>
        <Field label="Ürün Linki (elle)"><Input value={s.productUrl} onChange={(e) => setS((st) => ({ ...st, productUrl: e.target.value, productId: "" }))} placeholder="https://…" /></Field>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-4 flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={back}><ArrowLeft className="size-4" /> Yazılara Dön</Button>
        <span className="text-lg font-semibold">{s.id ? "Yazıyı Düzenle" : "Yeni İçerik Oluştur"}</span>
        <Button type="button" size="sm" className="ml-auto" onClick={save} disabled={busy === "save"}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        {/* SOL: yazı alanları */}
        <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
          <Field label="Başlık"><Input value={s.title} onChange={(e) => set("title", e.target.value)} placeholder="Yazı başlığı" /></Field>

          <div className="space-y-1.5">
            <Label>Öne Çıkan Görsel</Label>
            <div className="flex items-center gap-3">
              {s.featuredImageUrl ? (
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.featuredImageUrl} alt="Öne çıkan" className="h-20 w-32 rounded-md border object-cover" />
                  <button type="button" title="Kaldır" onClick={() => setS((st) => ({ ...st, featuredMediaId: 0, featuredImageUrl: null }))} className="absolute -right-2 -top-2 rounded-full border bg-background p-0.5 text-destructive shadow"><X className="size-3.5" /></button>
                </div>
              ) : <div className="flex h-20 w-32 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">Görsel yok</div>}
              <Button type="button" variant="outline" size="sm" onClick={() => setPicker("featured")}><ImagePlus className="size-4" /> {s.featuredImageUrl ? "Değiştir" : "Görsel Seç"}</Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between"><Label>İçerik</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setPicker("content")}><ImagePlus className="size-4" /> İçeriğe Görsel Ekle</Button>
            </div>
            <RichEditor key={editorKey} name="content" defaultValue={s.content} injectHtml={inject.html} injectNonce={inject.nonce} injectImage={{ src: injectImg.src, alt: injectImg.alt }} injectImageNonce={injectImg.nonce} />
          </div>

          <Field label="Özet (opsiyonel)"><textarea className={ta} value={s.excerpt} onChange={(e) => set("excerpt", e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Durum"><select className={sel} value={s.status} onChange={(e) => set("status", e.target.value)}><option value="draft">Taslak</option><option value="publish">Yayında</option><option value="pending">Beklemede</option><option value="private">Gizli</option></select></Field>
            <Field label="Kategoriler"><MultiSelect name="categoryIds" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={s.categoryIds.map(String)} placeholder="Kategori seç…" /></Field>
            <Field label="Etiketler"><MultiSelect name="tagIds" options={tags.map((t) => ({ key: String(t.id), label: t.name }))} defaultValue={s.tagIds.map(String)} placeholder="Etiket seç…" /></Field>
          </div>

          {seoPlugin && (
            <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-primary" /> SEO ({SEO_LABEL[seoPlugin]})</p>
                <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genSeo}>{busy === "seo" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile SEO Üret</Button>
              </div>
              <Field label="SEO Başlığı"><Input value={s.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} placeholder="≤60 karakter" maxLength={80} /></Field>
              <Field label="Meta Açıklaması"><textarea className={ta} value={s.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} placeholder="≤155 karakter" maxLength={180} /></Field>
              <Field label="Odak Anahtar Kelime"><Input value={s.focusKeyword} onChange={(e) => set("focusKeyword", e.target.value)} placeholder="Örn: pencere silikonu" /></Field>
            </div>
          )}
        </form>

        {/* SAĞ: AI üretim accordionları */}
        <div className="space-y-3">
          <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-primary" /> AI ile Üret</p>
          <Accordion
            defaultOpen="auto"
            items={[
              {
                key: "auto", icon: <Wand2 className="size-4 text-primary" />, title: "1 · Tam Otomatik",
                content: (
                  <div className="space-y-3">
                    {sourceInputs}
                    <Button type="button" className="w-full" disabled={!!busy} onClick={genAuto}>{busy === "auto" ? <><Loader2 className="size-4 animate-spin" /> Üretiliyor…</> : <><Wand2 className="size-4" /> Tümünü Otomatik Üret</>}</Button>
                    <p className="text-xs text-muted-foreground">Konudan başlık → outline → içerik → SEO tek seferde üretilir ve editöre yüklenir. Daha önce üretilmiş/aynı başlıklar tekrarlanmaz.</p>
                  </div>
                ),
              },
              {
                key: "manual", icon: <ListPlus className="size-4 text-primary" />, title: "2 · Manuel (adım adım)",
                content: (
                  <div className="space-y-3">
                    {sourceInputs}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genTitles}>{busy === "titles" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Başlık Öner</Button>
                      <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genOutline}>{busy === "outline" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Outline Üret</Button>
                      <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genContent}>{busy === "content" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} İçerik Üret</Button>
                    </div>
                    {titles.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Başlık önerileri (seç):</p>
                        {titles.map((t, i) => <button type="button" key={i} onClick={() => { set("title", t); setTitles([]); }} className="block w-full rounded border px-2 py-1.5 text-left text-sm hover:border-primary/50 hover:bg-muted/40">{t}</button>)}
                      </div>
                    )}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between"><p className="text-xs font-medium text-muted-foreground">Outline (seviye + başlık)</p><Button type="button" variant="outline" size="sm" onClick={addOutline}><ListPlus className="size-4" /> Satır</Button></div>
                      {outline.length === 0 ? <p className="text-xs text-muted-foreground">Outline yok.</p>
                        : outline.map((o, i) => (
                          <div key={i} className="flex items-center gap-1.5">
                            <select className={sel} style={{ maxWidth: 72 }} value={o.level} onChange={(e) => setOutline((arr) => arr.map((x, j) => j === i ? { ...x, level: e.target.value as OutlineItem["level"] } : x))}><option value="h2">H2</option><option value="h3">H3</option><option value="h4">H4</option></select>
                            <Input value={o.heading} onChange={(e) => setOutline((arr) => arr.map((x, j) => j === i ? { ...x, heading: e.target.value } : x))} placeholder="Başlık" />
                            <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => moveOutline(i, -1)}><ChevronUp className="size-4" /></button>
                            <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => moveOutline(i, 1)}><ChevronDown className="size-4" /></button>
                            <button type="button" className="text-destructive" onClick={() => setOutline((arr) => arr.filter((_, j) => j !== i))}><X className="size-4" /></button>
                          </div>
                        ))}
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>

      <ImagePicker open={picker !== null} onClose={() => setPicker(null)} onUploaded={onUploaded} channelId={channelId} postId={s.id} defaultQuery={s.topic || s.productName || s.title} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
