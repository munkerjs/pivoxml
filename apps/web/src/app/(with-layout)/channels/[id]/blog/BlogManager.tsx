"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, RefreshCw, ArrowLeft, ExternalLink, Sparkles, ChevronUp, ChevronDown, X, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { RichEditor } from "@/components/ui/RichEditor";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { confirmDialog } from "@/lib/confirm";
import {
  listWpPosts, getWpPost, saveWpPost, deleteWpPost, listWpCategories, listWpTags, getBlogSeoPlugin, generateBlogSeo,
  generateBlogTitles, generateBlogOutline, generateBlogContent,
  type WpPost, type WpTerm, type OutlineItem,
} from "../blogActions";
import { ImagePicker, type UploadedImage } from "./ImagePicker";

type BlogSeoPlugin = "rankmath" | "seopress" | null;
const SEO_PLUGIN_LABEL: Record<"rankmath" | "seopress", string> = { rankmath: "Rank Math", seopress: "SEOPress" };

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const ta = "min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

type EditorState = {
  id?: number; title: string; content: string; excerpt: string; status: string;
  categoryIds: number[]; tagIds: number[];
  featuredMediaId: number; featuredImageUrl: string | null; uploadedMediaIds: number[];
  seoTitle: string; seoDescription: string; focusKeyword: string;
  topic: string; productName: string; productUrl: string;
};
const EMPTY: EditorState = { title: "", content: "", excerpt: "", status: "draft", categoryIds: [], tagIds: [], featuredMediaId: 0, featuredImageUrl: null, uploadedMediaIds: [], seoTitle: "", seoDescription: "", focusKeyword: "", topic: "", productName: "", productUrl: "" };

export function BlogManager({ channelId }: { channelId: string }) {
  const [posts, setPosts] = React.useState<WpPost[] | null>(null);
  const [cats, setCats] = React.useState<WpTerm[]>([]);
  const [tags, setTags] = React.useState<WpTerm[]>([]);
  const [editor, setEditor] = React.useState<EditorState | null>(null);
  const [loadingPost, setLoadingPost] = React.useState(false);
  const [seoPlugin, setSeoPlugin] = React.useState<BlogSeoPlugin>(null);

  const loadPosts = React.useCallback(async () => {
    const r = await listWpPosts(channelId);
    if (r.ok) setPosts(r.items ?? []); else { setPosts([]); toast.error(r.error ?? "Yazılar alınamadı"); }
  }, [channelId]);
  React.useEffect(() => { loadPosts(); }, [loadPosts]);
  React.useEffect(() => {
    listWpCategories(channelId).then((r) => { if (r.ok) setCats(r.items ?? []); });
    listWpTags(channelId).then((r) => { if (r.ok) setTags(r.items ?? []); });
    getBlogSeoPlugin(channelId).then((r) => setSeoPlugin(r.plugin));
  }, [channelId]);

  const openNew = () => setEditor({ ...EMPTY });
  const openEdit = async (p: WpPost) => {
    setLoadingPost(true);
    const r = await getWpPost(channelId, p.id);
    setLoadingPost(false);
    if (!r.ok || !r.item) return toast.error(r.error ?? "Yazı alınamadı");
    setEditor({ id: r.item.id, title: r.item.title, content: r.item.content, excerpt: r.item.excerpt, status: r.item.status, categoryIds: r.item.categoryIds, tagIds: r.item.tagIds, featuredMediaId: r.item.featuredMediaId, featuredImageUrl: r.item.featuredImageUrl, uploadedMediaIds: [], seoTitle: r.item.seoTitle, seoDescription: r.item.seoDescription, focusKeyword: r.item.focusKeyword, topic: "", productName: "", productUrl: "" });
  };
  const del = async (p: WpPost) => {
    if (!(await confirmDialog({ text: `"${p.title}" yazısı silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const r = await deleteWpPost(channelId, p.id);
    if (r.ok) { toast.success(r.mediaDeleted ? `Silindi (${r.mediaDeleted} görsel de temizlendi)` : "Silindi"); loadPosts(); } else toast.error(r.error ?? "Silinemedi");
  };

  if (editor) return <Editor channelId={channelId} cats={cats} tags={tags} seoPlugin={seoPlugin} state={editor} setState={setEditor} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); loadPosts(); }} />;

  if (posts === null || loadingPost) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={loadPosts}><RefreshCw className="size-4" /> Yenile</Button>
        <Button size="sm" className="ml-auto" onClick={openNew}><Plus className="size-4" /> Yeni Yazı</Button>
      </div>
      <div className="rounded-lg border"><Table>
        <TableHeader><TableRow><TableHead>Başlık</TableHead><TableHead>Durum</TableHead><TableHead>Tarih</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
        <TableBody>
          {posts.length === 0 ? <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Yazı yok.</TableCell></TableRow>
            : posts.map((p) => (
              <TableRow key={p.id}>
                <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => openEdit(p)}>{p.title}</button></TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.status}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.date ? new Date(p.date).toLocaleDateString("tr-TR") : "—"}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {p.link && <a href={p.link} target="_blank" rel="noreferrer" className="mr-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ExternalLink className="size-3.5" /> Sitede Gör</a>}
                  <Button variant="ghost" size="sm" onClick={() => openEdit(p)}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(p)}><Trash2 className="size-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table></div>
    </div>
  );
}

function Editor({ channelId, cats, tags, seoPlugin, state, setState, onClose, onSaved }: {
  channelId: string; cats: WpTerm[]; tags: WpTerm[]; seoPlugin: BlogSeoPlugin; state: EditorState;
  setState: React.Dispatch<React.SetStateAction<EditorState | null>>; onClose: () => void; onSaved: () => void;
}) {
  const set = <K extends keyof EditorState>(k: K, v: EditorState[K]) => setState((s) => (s ? { ...s, [k]: v } : s));
  const [outline, setOutline] = React.useState<OutlineItem[]>([]);
  const [titles, setTitles] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState<"" | "titles" | "outline" | "content" | "seo" | "save">("");
  const [inject, setInject] = React.useState<{ html?: string; nonce: number }>({ nonce: 0 });
  const [injectImg, setInjectImg] = React.useState<{ src: string; alt: string; nonce: number }>({ src: "", alt: "", nonce: 0 });
  const [picker, setPicker] = React.useState<null | "featured" | "content">(null);
  const formRef = React.useRef<HTMLFormElement>(null);

  // Picker WP'ye yükledikten sonra çağırır: öne çıkan ise state'e yaz, içerik ise editöre enjekte et. Her durumda medya id takip edilir.
  const onUploaded = (img: UploadedImage) => {
    const mode = picker;
    setState((s) => (s ? { ...s, uploadedMediaIds: [...s.uploadedMediaIds, img.mediaId] } : s));
    if (mode === "featured") {
      setState((s) => (s ? { ...s, featuredMediaId: img.mediaId, featuredImageUrl: img.sourceUrl } : s));
      toast.success("Öne çıkan görsel ayarlandı");
    } else {
      setInjectImg({ src: img.sourceUrl, alt: img.alt, nonce: Date.now() });
      toast.success("Görsel içeriğe eklendi");
    }
  };

  const genTitles = async () => { setBusy("titles"); const r = await generateBlogTitles(state.topic, state.productName); setBusy(""); if (r.ok) setTitles(r.titles ?? []); else toast.error(r.error ?? "Hata"); };
  const genOutline = async () => { setBusy("outline"); const r = await generateBlogOutline(state.topic, state.title, state.productName); setBusy(""); if (r.ok) setOutline(r.outline ?? []); else toast.error(r.error ?? "Hata"); };
  const genContent = async () => {
    if (!outline.length) return toast.error("Önce outline üretin/ekleyin.");
    setBusy("content");
    const r = await generateBlogContent(state.topic, state.title, outline, state.productName, state.productUrl);
    setBusy("");
    if (r.ok && r.html) setInject({ html: r.html, nonce: Date.now() });
    else toast.error(r.error ?? "Hata");
  };

  const genSeo = async () => {
    if (!state.title.trim()) return toast.error("Önce başlık girin/seçin.");
    const fd = formRef.current ? new FormData(formRef.current) : null;
    const content = fd ? String(fd.get("content") ?? "") : state.content;
    setBusy("seo");
    const r = await generateBlogSeo(channelId, state.title, state.topic, content);
    setBusy("");
    if (r.ok && r.seo) setState((s) => (s ? { ...s, seoTitle: r.seo!.seoTitle, seoDescription: r.seo!.seoDescription, focusKeyword: r.seo!.focusKeyword } : s));
    else toast.error(r.error ?? "SEO üretilemedi");
  };

  const addOutline = () => setOutline((o) => [...o, { level: "h2", heading: "" }]);
  const moveOutline = (i: number, d: -1 | 1) => setOutline((o) => { const n = [...o]; const j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const save = async () => {
    if (!state.title.trim()) return toast.error("Başlık zorunlu.");
    const fd = formRef.current ? new FormData(formRef.current) : null;
    const content = fd ? String(fd.get("content") ?? "") : state.content;
    const categoryIds = fd ? fd.getAll("categoryIds").map(Number) : state.categoryIds;
    const tagIds = fd ? fd.getAll("tagIds").map(Number) : state.tagIds;
    setBusy("save");
    const r = await saveWpPost(channelId, { id: state.id, title: state.title, content, excerpt: state.excerpt, status: state.status, categoryIds, tagIds, featuredMediaId: state.featuredMediaId, attachMediaIds: state.uploadedMediaIds, seoTitle: state.seoTitle, seoDescription: state.seoDescription, focusKeyword: state.focusKeyword });
    setBusy("");
    if (r.ok) { toast.success(state.id ? "Yazı güncellendi" : "Yazı oluşturuldu"); onSaved(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onClose}><ArrowLeft className="size-4" /> Listeye Dön</Button>
        <span className="text-sm font-medium">{state.id ? "Yazıyı Düzenle" : "Yeni Yazı"}</span>
        <Button type="submit" size="sm" className="ml-auto" disabled={busy === "save"}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
      </div>

      {/* AI üretim paneli */}
      <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
        <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-primary" /> AI ile Üret (opsiyonel)</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Konu"><Input value={state.topic} onChange={(e) => set("topic", e.target.value)} placeholder="Pencere kenarı boşluğu" /></Field>
          <Field label="Ürün Adı (ops.)"><Input value={state.productName} onChange={(e) => set("productName", e.target.value)} placeholder="Sista Silikon" /></Field>
          <Field label="Ürün Linki (ops.)"><Input value={state.productUrl} onChange={(e) => set("productUrl", e.target.value)} placeholder="https://…" /></Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genTitles}>{busy === "titles" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Başlık Öner</Button>
          <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genOutline}>{busy === "outline" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Outline Üret</Button>
          <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genContent}>{busy === "content" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} İçerik Üret</Button>
        </div>
        {titles.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Başlık önerileri (tıklayarak seç):</p>
            {titles.map((t, i) => <button type="button" key={i} onClick={() => { set("title", t); setTitles([]); }} className="block w-full rounded border px-2 py-1.5 text-left text-sm hover:border-primary/50 hover:bg-muted/40">{t}</button>)}
          </div>
        )}
        {/* Outline editör */}
        <div className="space-y-2">
          <div className="flex items-center justify-between"><p className="text-xs font-medium text-muted-foreground">Outline (seviye + başlık; düzenlenebilir)</p><Button type="button" variant="outline" size="sm" onClick={addOutline}><Plus className="size-4" /> Satır</Button></div>
          {outline.length === 0 ? <p className="text-xs text-muted-foreground">Outline yok. &quot;Outline Üret&quot; veya &quot;Satır&quot; ile ekleyin.</p>
            : outline.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <select className={sel} style={{ maxWidth: 90 }} value={o.level} onChange={(e) => setOutline((arr) => arr.map((x, j) => j === i ? { ...x, level: e.target.value as OutlineItem["level"] } : x))}><option value="h2">H2</option><option value="h3">H3</option><option value="h4">H4</option></select>
                <Input value={o.heading} onChange={(e) => setOutline((arr) => arr.map((x, j) => j === i ? { ...x, heading: e.target.value } : x))} placeholder="Başlık" />
                <Button type="button" variant="ghost" size="sm" onClick={() => moveOutline(i, -1)}><ChevronUp className="size-4" /></Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => moveOutline(i, 1)}><ChevronDown className="size-4" /></Button>
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setOutline((arr) => arr.filter((_, j) => j !== i))}><X className="size-4" /></Button>
              </div>
            ))}
        </div>
      </div>

      {/* Yazı alanları */}
      <Field label="Başlık"><Input value={state.title} onChange={(e) => set("title", e.target.value)} placeholder="Yazı başlığı" /></Field>

      {/* Öne çıkan görsel */}
      <div className="space-y-1.5">
        <Label>Öne Çıkan Görsel</Label>
        <div className="flex items-center gap-3">
          {state.featuredImageUrl ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={state.featuredImageUrl} alt="Öne çıkan" className="h-20 w-32 rounded-md border object-cover" />
              <button type="button" title="Kaldır" onClick={() => setState((s) => (s ? { ...s, featuredMediaId: 0, featuredImageUrl: null } : s))}
                className="absolute -right-2 -top-2 rounded-full border bg-background p-0.5 text-destructive shadow"><X className="size-3.5" /></button>
            </div>
          ) : <div className="flex h-20 w-32 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">Görsel yok</div>}
          <Button type="button" variant="outline" size="sm" onClick={() => setPicker("featured")}>
            <ImagePlus className="size-4" /> {state.featuredImageUrl ? "Değiştir" : "Görsel Seç"}
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between"><Label>İçerik</Label>
          <Button type="button" variant="outline" size="sm" onClick={() => setPicker("content")}>
            <ImagePlus className="size-4" /> İçeriğe Görsel Ekle
          </Button>
        </div>
        <RichEditor key={state.id ?? "new"} name="content" defaultValue={state.content} injectHtml={inject.html} injectNonce={inject.nonce} injectImage={{ src: injectImg.src, alt: injectImg.alt }} injectImageNonce={injectImg.nonce} />
      </div>
      <Field label="Özet (opsiyonel)"><textarea className={ta} value={state.excerpt} onChange={(e) => set("excerpt", e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Durum"><select className={sel} value={state.status} onChange={(e) => set("status", e.target.value)}><option value="draft">Taslak</option><option value="publish">Yayında</option><option value="pending">Beklemede</option><option value="private">Gizli</option></select></Field>
        <Field label="Kategoriler"><MultiSelect name="categoryIds" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={state.categoryIds.map(String)} placeholder="Kategori seç…" /></Field>
        <Field label="Etiketler"><MultiSelect name="tagIds" options={tags.map((t) => ({ key: String(t.id), label: t.name }))} defaultValue={state.tagIds.map(String)} placeholder="Etiket seç…" /></Field>
      </div>

      {/* SEO — yalnız sitede eklenti seçiliyse; o eklentinin alanlarını doldurur */}
      {seoPlugin && (
        <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-primary" /> SEO ({SEO_PLUGIN_LABEL[seoPlugin]})</p>
            <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={genSeo}>{busy === "seo" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} AI ile SEO Üret</Button>
          </div>
          <Field label="SEO Başlığı"><Input value={state.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} placeholder="Arama sonuçlarında görünecek başlık (≤60)" maxLength={80} /></Field>
          <Field label="Meta Açıklaması"><textarea className={ta} value={state.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} placeholder="Arama sonuçlarındaki açıklama (≤155)" maxLength={180} /></Field>
          <Field label="Odak Anahtar Kelime"><Input value={state.focusKeyword} onChange={(e) => set("focusKeyword", e.target.value)} placeholder="Örn: pencere silikonu" /></Field>
          <p className="text-xs text-muted-foreground">Bu alanlar sitedeki <strong>{SEO_PLUGIN_LABEL[seoPlugin]}</strong> eklentisinin yazı meta&apos;sına yazılır.</p>
        </div>
      )}

      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>Vazgeç</Button>
        <Button type="submit" disabled={busy === "save"}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
      </div>

      <ImagePicker open={picker !== null} onClose={() => setPicker(null)} onUploaded={onUploaded} channelId={channelId} postId={state.id} defaultQuery={state.topic || state.productName || state.title} />
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
