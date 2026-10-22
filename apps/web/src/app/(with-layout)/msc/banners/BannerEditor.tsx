"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Loader2, Sparkles, Wand2, Search, X, Plus, Trash2, Upload, Download, Link2, RotateCcw, Save, ImageIcon, AlertTriangle, ChevronUp, ChevronDown,
} from "lucide-react";
import type { BannerTemplateRow, BannerRow, ProductSearchHit } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  BANNER_DIRECTIONS, BANNER_MODELS, EMPTY_COPY, FEATURE_ICONS, MAX_PRODUCTS, MAX_REFERENCES, MAX_VARIANTS, sanitizeBannerSettings,
  type BannerComponents, type BannerCopy, type BannerSettings,
} from "@/lib/banners/catalog";
import { uploadMscImages } from "../actions";
import {
  saveTemplateAction, extractStyleAction, searchBannerProducts, writeCopyAction, generateBannerAction, deleteBannerAction, type BannerSiteOption,
} from "./actions";
import { SizePicker } from "./SizePicker";

const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";
const area = "min-h-[72px] w-full rounded-md border bg-background px-3 py-2 text-sm";
const COMPONENT_LABELS: { key: keyof BannerComponents; label: string; hint: string }[] = [
  { key: "eyebrow", label: "Üst etiket", hint: "Küçük, büyük harf, geniş aralıklı (ör. KESİNTİSİZ PERFORMANS)" },
  { key: "title", label: "Başlık", hint: "Koyu, çok büyük 1. satır (ör. Orijinal)" },
  { key: "titleAccent", label: "Vurgulu başlık", hint: "Vurgu renkli 2. satır (ör. Kartuş ve Tonerler)" },
  { key: "subtitle", label: "Alt metin", hint: "1–2 kısa satır" },
  { key: "features", label: "İkonlu özellikler", hint: "Daire içinde ikon + kısa etiket (3 adet)" },
  { key: "brandLogo", label: "Marka logosu", hint: "Üretimde yüklenen logo birebir konur" },
  { key: "tagline", label: "Alt slogan", hint: "İnce çizgi + küçük metin (ör. for ideas that last)" },
];
const ICON_LABEL: Record<string, string> = {
  shield: "Kalkan", printer: "Yazıcı", leaf: "Yaprak", pen: "Kalem", diamond: "Elmas", gear: "Dişli", truck: "Kargo", star: "Yıldız",
  check: "Onay", clock: "Saat", droplet: "Damla", bolt: "Şimşek", heart: "Kalp", box: "Kutu", sparkle: "Parıltı", ruler: "Cetvel", battery: "Pil", lock: "Kilit",
};
const fmtUsd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
const fmtDate = (s: string) => new Date(s).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

type PickedProduct = Pick<ProductSearchHit, "id" | "name" | "image" | "brand">;

export function BannerEditor({ template, sites, initialBanners, falKeySet, initialTab }: {
  template: BannerTemplateRow; sites: BannerSiteOption[]; initialBanners: BannerRow[]; falKeySet: boolean; initialTab: "uretim" | "galeri" | "ayarlar";
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<string>(initialTab);
  const [saved, setSaved] = React.useState(() => ({ name: template.name, channelId: template.channelId, width: template.width, height: template.height, settings: sanitizeBannerSettings(template.settings) }));
  const [banners, setBanners] = React.useState(initialBanners);
  const [prefill, setPrefill] = React.useState<BannerRow | null>(null);

  const changeTab = (t: string) => {
    setTab(t);
    const u = new URL(window.location.href); u.searchParams.set("tab", t); window.history.replaceState(null, "", u.toString());
  };

  return (
    <Tabs value={tab} onValueChange={changeTab}>
      <TabsList>
        <TabsTrigger value="uretim">Üretim</TabsTrigger>
        <TabsTrigger value="galeri">Galeri {banners.length > 0 && <span className="ml-1 rounded-full bg-muted px-1.5 text-xs">{banners.length}</span>}</TabsTrigger>
        <TabsTrigger value="ayarlar">Şablon Ayarları</TabsTrigger>
      </TabsList>
      <TabsContent value="uretim" className="pt-4">
        <ProduceTab templateId={template.id} saved={saved} falKeySet={falKeySet} prefill={prefill} onPrefillUsed={() => setPrefill(null)}
          onGenerated={(rows) => setBanners((b) => [...rows, ...b])} onOpenSettings={() => changeTab("ayarlar")} />
      </TabsContent>
      <TabsContent value="galeri" className="pt-4">
        <GalleryTab templateId={template.id} banners={banners} onDeleted={(id) => setBanners((b) => b.filter((x) => x.id !== id))}
          onReuse={(b) => { setPrefill(b); changeTab("uretim"); }} />
      </TabsContent>
      <TabsContent value="ayarlar" className="pt-4">
        <SettingsTab templateId={template.id} sites={sites} saved={saved} onSaved={(v) => { setSaved(v); router.refresh(); }} />
      </TabsContent>
    </Tabs>
  );
}

/* ——————————————————————————— Üretim ——————————————————————————— */

function ProduceTab({ templateId, saved, falKeySet, prefill, onPrefillUsed, onGenerated, onOpenSettings }: {
  templateId: string; saved: { width: number; height: number; settings: BannerSettings }; falKeySet: boolean;
  prefill: BannerRow | null; onPrefillUsed: () => void; onGenerated: (rows: BannerRow[]) => void; onOpenSettings: () => void;
}) {
  const s = saved.settings, comp = s.components;
  const [products, setProducts] = React.useState<PickedProduct[]>([]);
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<ProductSearchHit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [brief, setBrief] = React.useState("");
  const [copy, setCopy] = React.useState<BannerCopy>(EMPTY_COPY);
  const [writing, setWriting] = React.useState(false);
  const [direction, setDirection] = React.useState("");
  const [size, setSize] = React.useState({ w: saved.width, h: saved.height });
  const [modelId, setModelId] = React.useState(s.modelId);
  const [count, setCount] = React.useState(2);
  const [generating, setGenerating] = React.useState(false);
  const [results, setResults] = React.useState<BannerRow[]>([]);
  const [uploadingLogo, setUploadingLogo] = React.useState(false);

  React.useEffect(() => { setSize({ w: saved.width, h: saved.height }); setModelId(saved.settings.modelId); }, [saved]);
  React.useEffect(() => {
    if (!prefill) return;
    setCopy({ ...EMPTY_COPY, ...(prefill.copy as Partial<BannerCopy>) });
    setDirection(prefill.direction ?? "");
    if (prefill.width && prefill.height) setSize({ w: prefill.width, h: prefill.height });
    toast.info("Banner'ın metni ve görsel yönü yüklendi. Ürünleri yeniden seçin.");
    onPrefillUsed();
  }, [prefill, onPrefillUsed]);

  React.useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return; }
    const h = setTimeout(async () => { setSearching(true); setHits(await searchBannerProducts(t).catch(() => [])); setSearching(false); }, 300);
    return () => clearTimeout(h);
  }, [q]);

  const add = (p: ProductSearchHit) => {
    if (products.some((x) => x.id === p.id)) return;
    if (products.length >= MAX_PRODUCTS) { toast.error(`En fazla ${MAX_PRODUCTS} ürün seçilebilir.`); return; }
    setProducts((ps) => [...ps, { id: p.id, name: p.name, image: p.image, brand: p.brand }]);
    setQ(""); setHits([]);
  };
  const move = (i: number, d: -1 | 1) => setProducts((ps) => { const n = [...ps]; const j = i + d; if (j < 0 || j >= n.length) return ps; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const write = async () => {
    setWriting(true);
    const r = await writeCopyAction(templateId, products.map((p) => p.id), brief);
    setWriting(false);
    if (!r.ok) { toast.error(r.error); return; }
    setCopy((c) => ({ ...r.copy, logoUrl: c.logoUrl ?? null }));
  };
  const setFeat = (i: number, patch: Partial<BannerCopy["features"][number]>) => setCopy((c) => ({ ...c, features: c.features.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  const uploadLogo = async (f: File) => {
    setUploadingLogo(true);
    try { const fd = new FormData(); fd.append("files", f); const r = await uploadMscImages(fd); if (r.ok && r.urls?.[0]) setCopy((c) => ({ ...c, logoUrl: r.urls![0] })); else toast.error(r.error ?? "Yüklenemedi"); }
    finally { setUploadingLogo(false); }
  };

  const model = BANNER_MODELS.find((m) => m.id === modelId) ?? BANNER_MODELS[0];
  const hasText = (comp.eyebrow && copy.eyebrow) || (comp.title && copy.title) || (comp.titleAccent && copy.titleAccent) || (comp.subtitle && copy.subtitle);
  const generate = async () => {
    setGenerating(true);
    const r = await generateBannerAction(templateId, { mscIds: products.map((p) => p.id), copy, direction, width: size.w, height: size.h, modelId, count });
    setGenerating(false);
    if (!r.ok) { toast.error(r.error); return; }
    setResults((x) => [...r.banners, ...x]);
    onGenerated(r.banners);
    toast.success(`${r.banners.length} banner üretildi (${fmtUsd(r.costUsd)}).`);
    if (r.errors.length) toast.warning(`${count - r.banners.length} varyant üretilemedi: ${r.errors[0]}`);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="space-y-5">
        {!falKeySet && <Notice>fal.ai anahtarı tanımlı değil — <Link className="underline" href="/tools/ai">Entegrasyonlar</Link>&apos;dan ekleyin.</Notice>}
        {!s.references.length && <Notice>Şablonda referans banner yok; tasarım dili yalnız yazılı tariften gelir. <button type="button" className="underline" onClick={onOpenSettings}>Örnek banner yükleyin</button> — tutarlılık için önemli.</Notice>}

        <Section title="1. Ürünler" hint={`Banner'da yer alacak ürünler (en fazla ${MAX_PRODUCTS}; ilk seçilen öne çıkar). Ürünün ilk görseli AI'a referans gider.`}>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Ürün adı, SKU, barkod, marka…" value={q} onChange={(e) => setQ(e.target.value)} />
            {searching && <Loader2 className="absolute right-2.5 top-2.5 size-4 animate-spin text-muted-foreground" />}
            {hits.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover shadow-lg">
                {hits.map((h) => (
                  <button key={h.id} type="button" onClick={() => add(h)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-accent">
                    <Thumb src={h.image} size={36} />
                    <span className="min-w-0 flex-1"><span className="line-clamp-1">{h.name}</span><span className="text-xs text-muted-foreground">{h.brand ?? ""} {h.sku ? `· ${h.sku}` : ""}</span></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {products.length > 0 && (
            <ul className="space-y-1.5">
              {products.map((p, i) => (
                <li key={p.id} className="flex items-center gap-2 rounded-md border p-1.5 text-sm">
                  <Thumb src={p.image} size={40} />
                  <span className="min-w-0 flex-1 line-clamp-2">{p.name}{!p.image && <span className="ml-1 text-xs text-amber-600">(görseli yok — atlanır)</span>}</span>
                  <Button variant="ghost" size="icon" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} title="Yukarı"><ChevronUp className="size-4" /></Button>
                  <Button variant="ghost" size="icon" className="size-7" disabled={i === products.length - 1} onClick={() => move(i, 1)} title="Aşağı"><ChevronDown className="size-4" /></Button>
                  <Button variant="ghost" size="icon" className="size-7" onClick={() => setProducts((ps) => ps.filter((x) => x.id !== p.id))} title="Kaldır"><X className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="2. Metinler" hint="Banner'da birebir yazılacak metinler. AI şablonun üslubuyla yazar; istediğiniz gibi düzeltin.">
          <div className="space-y-1.5">
            <Label>Banner&apos;ın mesajı (isteğe bağlı)</Label>
            <Input value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="ör. Orijinal kartuşlarda kesintisiz baskı · Rotring mekanik kalemler" />
          </div>
          <Button variant="outline" size="sm" onClick={write} disabled={writing}>{writing ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Metinleri AI yazsın</Button>
          <div className="grid gap-3 sm:grid-cols-2">
            {comp.eyebrow && <TextField label="Üst etiket" value={copy.eyebrow} onChange={(v) => setCopy((c) => ({ ...c, eyebrow: v }))} placeholder="KESİNTİSİZ PERFORMANS" />}
            {comp.title && <TextField label="Başlık" value={copy.title} onChange={(v) => setCopy((c) => ({ ...c, title: v }))} placeholder="Orijinal" />}
            {comp.titleAccent && <TextField label="Vurgulu başlık" value={copy.titleAccent} onChange={(v) => setCopy((c) => ({ ...c, titleAccent: v }))} placeholder="Kartuş ve Tonerler" />}
            {comp.tagline && <TextField label="Alt slogan" value={copy.tagline} onChange={(v) => setCopy((c) => ({ ...c, tagline: v }))} placeholder="for ideas that last" />}
          </div>
          {comp.subtitle && (
            <div className="space-y-1.5"><Label>Alt metin</Label>
              <textarea className={area} value={copy.subtitle} onChange={(e) => setCopy((c) => ({ ...c, subtitle: e.target.value }))} placeholder="Daha net baskılar, daha uzun ömür." /></div>
          )}
          {comp.features && (
            <div className="space-y-1.5">
              <Label>İkonlu özellikler</Label>
              {copy.features.map((f, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input value={f.label} onChange={(e) => setFeat(i, { label: e.target.value })} placeholder="Orijinal Kalite" />
                  <select className={`${sel} w-36`} value={f.icon} onChange={(e) => setFeat(i, { icon: e.target.value })}>
                    {FEATURE_ICONS.map((ic) => <option key={ic} value={ic}>{ICON_LABEL[ic] ?? ic}</option>)}
                  </select>
                  <Button variant="ghost" size="icon" className="size-8" onClick={() => setCopy((c) => ({ ...c, features: c.features.filter((_, j) => j !== i) }))}><X className="size-4" /></Button>
                </div>
              ))}
              {copy.features.length < 4 && <Button variant="ghost" size="sm" onClick={() => setCopy((c) => ({ ...c, features: [...c.features, { label: "", icon: "check" }] }))}><Plus className="size-4" /> Özellik ekle</Button>}
            </div>
          )}
          {comp.brandLogo && (
            <div className="space-y-1.5">
              <Label>Marka logosu</Label>
              <div className="flex items-center gap-2">
                {copy.logoUrl && <Thumb src={copy.logoUrl} size={44} contain />}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                  {uploadingLogo ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {copy.logoUrl ? "Değiştir" : "Logo yükle"}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = ""; }} />
                </label>
                {copy.logoUrl && <Button variant="ghost" size="sm" onClick={() => setCopy((c) => ({ ...c, logoUrl: null }))}>Kaldır</Button>}
              </div>
              <p className="text-xs text-muted-foreground">Logo yüklenmezse banner&apos;a logo konmaz (AI&apos;ın logo uydurmaması için).</p>
            </div>
          )}
        </Section>

        <Section title="3. Görsel yönü" hint="Sahnenin nasıl olacağını tarif edin; şablonun sahne tarzının üzerine eklenir.">
          <div className="flex flex-wrap gap-1.5">
            {BANNER_DIRECTIONS.map((d) => (
              <button key={d.id} type="button" onClick={() => setDirection(d.prompt)}
                className={`rounded-full border px-2.5 py-1 text-xs ${direction === d.prompt ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent"}`}>{d.label}</button>
            ))}
          </div>
          <textarea className={area} value={direction} onChange={(e) => setDirection(e.target.value)}
            placeholder="ör. Ürünler beyaz ofis masasında, arkada bulanık yazıcı ve saksı bitkisi, sabah gün ışığı" />
        </Section>

        <Section title="4. Üretim">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Ölçü</Label><SizePicker width={size.w} height={size.h} onChange={(w, h) => setSize({ w, h })} /></div>
            <div className="space-y-1.5">
              <Label>Model</Label>
              <select className={sel} value={modelId} onChange={(e) => setModelId(e.target.value)}>
                {BANNER_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} — {fmtUsd(m.priceUsd)}/banner</option>)}
              </select>
              <p className="text-xs text-muted-foreground">{model.note}</p>
            </div>
            <div className="space-y-1.5">
              <Label>Varyant sayısı</Label>
              <select className={sel} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: MAX_VARIANTS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={generate} disabled={generating || !falKeySet || (!products.length && !hasText)}>
              {generating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {generating ? "Üretiliyor… (30–90 sn)" : `Banner Üret (${count})`}
            </Button>
            <span className="text-sm text-muted-foreground">Tahmini maliyet: <strong className="text-foreground">{fmtUsd(model.priceUsd * count)}</strong></span>
          </div>
        </Section>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Bu oturumda üretilenler</h3>
        {results.length === 0 ? (
          <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            <ImageIcon className="size-8" />
            Ürünleri seçip metinleri hazırlayın, sonra “Banner Üret”. Sonuçlar burada ve Galeri&apos;de görünür.
          </div>
        ) : results.map((b) => <BannerCard key={b.id} b={b} />)}
      </div>
    </div>
  );
}

/* ——————————————————————————— Galeri ——————————————————————————— */

function GalleryTab({ templateId, banners, onDeleted, onReuse }: { templateId: string; banners: BannerRow[]; onDeleted: (id: string) => void; onReuse: (b: BannerRow) => void }) {
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<"new" | "old">("new");
  const shown = React.useMemo(() => {
    const t = q.trim().toLocaleLowerCase("tr-TR");
    const list = banners.filter((b) => !t || Object.values(b.copy ?? {}).flat().join(" ").toLocaleLowerCase("tr-TR").includes(t));
    return sort === "new" ? list : [...list].reverse();
  }, [banners, q, sort]);
  const remove = async (b: BannerRow) => {
    if (!(await confirmDialog({ title: "Banner'ı sil", text: "Banner galeriden silinecek.", confirmText: "Sil", danger: true }))) return;
    const r = await deleteBannerAction(templateId, b.id);
    if (!r.ok) { toast.error(r.error); return; }
    onDeleted(b.id);
  };
  if (!banners.length) return <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">Bu şablondan henüz banner üretilmedi.</div>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Metinde ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={`${sel} w-auto`} value={sort} onChange={(e) => setSort(e.target.value as "new" | "old")} aria-label="Sırala">
          <option value="new">En yeni</option><option value="old">En eski</option>
        </select>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} banner</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {shown.map((b) => <BannerCard key={b.id} b={b} onReuse={() => onReuse(b)} onDelete={() => remove(b)} />)}
      </div>
    </div>
  );
}

function BannerCard({ b, onReuse, onDelete }: { b: BannerRow; onReuse?: () => void; onDelete?: () => void }) {
  const ext = b.url.split(".").pop() ?? "webp";
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(new URL(b.url, window.location.origin).toString()); toast.success("Bağlantı kopyalandı."); }
    catch { toast.error("Kopyalanamadı."); }
  };
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <a href={b.url} target="_blank" rel="noreferrer" className="block bg-muted/40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={b.url} alt="" className="w-full" loading="lazy" style={b.width && b.height ? { aspectRatio: `${b.width} / ${b.height}` } : undefined} />
      </a>
      <div className="flex flex-wrap items-center gap-1.5 p-2 text-xs text-muted-foreground">
        <span className="tabular-nums">{b.width}×{b.height}</span>·<span>{b.model}</span>·<span>{fmtDate(b.createdAt)}</span>
        <span className="ml-auto flex gap-1">
          <Button variant="outline" size="sm" asChild><a href={b.url} download={`banner-${b.id.slice(0, 8)}.${ext}`}><Download className="size-4" /> İndir</a></Button>
          <Button variant="ghost" size="sm" onClick={copyLink} title="Bağlantıyı kopyala"><Link2 className="size-4" /></Button>
          {onReuse && <Button variant="ghost" size="sm" onClick={onReuse} title="Metni ve görsel yönünü Üretim'e yükle"><RotateCcw className="size-4" /></Button>}
          {onDelete && <Button variant="ghost" size="sm" className="text-destructive" onClick={onDelete} title="Sil"><Trash2 className="size-4" /></Button>}
        </span>
      </div>
    </div>
  );
}

/* ——————————————————————————— Ayarlar ——————————————————————————— */

type Saved = { name: string; channelId: string | null; width: number; height: number; settings: BannerSettings };

function SettingsTab({ templateId, sites, saved, onSaved }: { templateId: string; sites: BannerSiteOption[]; saved: Saved; onSaved: (v: Saved) => void }) {
  const [f, setF] = React.useState<Saved>(saved);
  const [saving, setSaving] = React.useState(false);
  const [extracting, setExtracting] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const s = f.settings;
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const setS = (patch: Partial<BannerSettings>) => setF((x) => ({ ...x, settings: { ...x.settings, ...patch } }));

  const upload = async (files: FileList) => {
    const room = MAX_REFERENCES - s.references.length;
    if (room <= 0) { toast.error(`En fazla ${MAX_REFERENCES} referans.`); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      [...files].slice(0, room).forEach((file) => fd.append("files", file));
      const r = await uploadMscImages(fd);
      if (r.ok && r.urls?.length) setS({ references: [...s.references, ...r.urls].slice(0, MAX_REFERENCES) });
      else toast.error(r.error ?? "Yüklenemedi");
    } finally { setUploading(false); }
  };
  const extract = async () => {
    setExtracting(true);
    const r = await extractStyleAction(s.references);
    setExtracting(false);
    if (!r.ok) { toast.error(r.error); return; }
    setS(r.style);
    toast.success("Tasarım dili çıkarıldı — kontrol edip Kaydet'e basın.");
  };
  const save = async () => {
    setSaving(true);
    const r = await saveTemplateAction(templateId, f);
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    onSaved(f);
    toast.success("Şablon kaydedildi.");
  };

  return (
    <div className="space-y-5 pb-16">
      <Section title="Genel">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5"><Label>Şablon adı</Label><Input value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} /></div>
          <div className="space-y-1.5"><Label>Site</Label>
            <select className={sel} value={f.channelId ?? ""} onChange={(e) => setF((x) => ({ ...x, channelId: e.target.value || null }))}>
              <option value="">— Site seçme —</option>
              {sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5"><Label>Varsayılan ölçü</Label><SizePicker width={f.width} height={f.height} onChange={(w, h) => setF((x) => ({ ...x, width: w, height: h }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Varsayılan model</Label>
              <select className={sel} value={s.modelId} onChange={(e) => setS({ modelId: e.target.value })}>
                {BANNER_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5"><Label>Dosya biçimi</Label>
              <select className={sel} value={s.format} onChange={(e) => setS({ format: e.target.value as BannerSettings["format"] })}>
                <option value="webp">WebP (önerilen)</option><option value="jpg">JPG</option><option value="png">PNG</option>
              </select>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Referans banner'lar" hint={`Sitenizin mevcut banner'larından ${MAX_REFERENCES}'e kadar örnek yükleyin. Her üretimde AI'a stil referansı olarak gider — serinin tutarlılığı buradan gelir.`}>
        <div className="flex flex-wrap gap-3">
          {s.references.map((u, i) => (
            <div key={u} className="group relative w-56 overflow-hidden rounded-md border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Referans ${i + 1}`} className="aspect-video w-full object-cover" />
              <button type="button" onClick={() => setS({ references: s.references.filter((x) => x !== u) })} className="absolute right-1 top-1 rounded bg-background/90 p-1 opacity-0 shadow group-hover:opacity-100" title="Kaldır"><X className="size-4" /></button>
            </div>
          ))}
          {s.references.length < MAX_REFERENCES && (
            <label className="flex aspect-video w-56 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed text-sm text-muted-foreground hover:bg-accent">
              {uploading ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />} Banner yükle
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={extract} disabled={extracting || !s.references.length}>
          {extracting ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Referanslardan tasarım dilini çıkar (AI)
        </Button>
      </Section>

      <Section title="Tasarım dili" hint="AI'ın her banner'da uyacağı kurallar. Referanslardan otomatik doldurulabilir; dilediğiniz gibi düzeltin.">
        <AreaField label="Genel stil" value={s.styleGuide} onChange={(v) => setS({ styleGuide: v })} placeholder="Ferah, aydınlık, premium ama sade; bol beyaz alan; yumuşak gün ışığı…" />
        <div className="space-y-1.5">
          <Label>Renk paleti</Label>
          <div className="flex flex-wrap gap-2">
            {s.palette.map((p, i) => (
              <div key={i} className="flex items-center gap-1.5 rounded-md border p-1.5">
                <input type="color" value={p.hex} onChange={(e) => setS({ palette: s.palette.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)) })} className="size-7 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Renk" />
                <Input className="h-7 w-32 text-xs" value={p.name} placeholder="Rol (ör. Başlık)" onChange={(e) => setS({ palette: s.palette.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                <span className="font-mono text-xs text-muted-foreground">{p.hex}</span>
                <button type="button" onClick={() => setS({ palette: s.palette.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-destructive" title="Kaldır"><X className="size-3.5" /></button>
              </div>
            ))}
            {s.palette.length < 8 && <Button variant="ghost" size="sm" onClick={() => setS({ palette: [...s.palette, { name: "", hex: "#1E2A78" }] })}><Plus className="size-4" /> Renk</Button>}
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <AreaField label="Tipografi" value={s.typography} onChange={(v) => setS({ typography: v })} placeholder="Geometrik kalın sans başlık; üst etiket küçük büyük harf geniş aralıklı…" />
          <AreaField label="Yerleşim" value={s.layout} onChange={(v) => setS({ layout: v })} placeholder="Sol %40 metin bloğu, sağda ürünler; ikon satırı alt metnin altında…" />
          <AreaField label="Sahne tarzı" value={s.sceneStyle} onChange={(v) => setS({ sceneStyle: v })} placeholder="Beyaz ofis masası, bulanık arka plan, bitkiler, sabah ışığı, sığ alan derinliği…" />
          <AreaField label="Metin üslubu" value={s.copyTone} onChange={(v) => setS({ copyTone: v })} placeholder="Üst etiket 2 kelime; başlık tek güçlü kelime + ürün grubu; alt metin iki kısa satır…" />
        </div>
        <AreaField label="Ek kurallar / yasaklar" value={s.rules} onChange={(v) => setS({ rules: v })} placeholder="ör. Kişi/el gösterme. Arka planda başka marka görünmesin." />
      </Section>

      <Section title="Banner öğeleri" hint="Bu seride hangi metin öğeleri kullanılıyor? Kapalı olanlar banner'a hiç yazılmaz.">
        <div className="grid gap-2 sm:grid-cols-2">
          {COMPONENT_LABELS.map((c) => (
            <label key={c.key} className="flex items-start gap-3 rounded-md border p-2.5 text-sm">
              <Switch checked={s.components[c.key]} onCheckedChange={(v) => setS({ components: { ...s.components, [c.key]: v } })} />
              <span><span className="font-medium">{c.label}</span><span className="block text-xs text-muted-foreground">{c.hint}</span></span>
            </label>
          ))}
        </div>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        {dirty && <span className="text-sm text-amber-600">Kaydedilmemiş değişiklikler var — üretim kayıtlı şablonu kullanır.</span>}
        <Button variant="outline" disabled={!dirty || saving} onClick={() => setF(saved)}>Geri al</Button>
        <Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
      </div>
    </div>
  );
}

/* ——————————————————————————— küçük parçalar ——————————————————————————— */

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div><h3 className="text-sm font-semibold">{title}</h3>{hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}</div>
      {children}
    </section>
  );
}
function Notice({ children }: { children: React.ReactNode }) {
  return <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><div>{children}</div></div>;
}
function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <div className="space-y-1.5"><Label>{label}</Label><Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></div>;
}
function AreaField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <div className="space-y-1.5"><Label>{label}</Label><textarea className={area} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></div>;
}
function Thumb({ src, size, contain }: { src: string | null | undefined; size: number; contain?: boolean }) {
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" width={size} height={size} className={`shrink-0 rounded border bg-white ${contain ? "object-contain" : "object-cover"}`} style={{ width: size, height: size }} />
    : <span className="flex shrink-0 items-center justify-center rounded border bg-muted" style={{ width: size, height: size }}><ImageIcon className="size-4 text-muted-foreground" /></span>;
}
