"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw, Upload, Save, Copy, ExternalLink, Trash2, ShieldCheck, ThumbsUp, AlertTriangle } from "lucide-react";
import type { AffiliateProductDetail as Detail, AffiliateReviewRow, AffiliateReviewInsights } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { categoryPathLabels } from "@/lib/affiliate/taxonomy";
import { affiliateKindOf, PLATFORM_LABEL, EXTERNAL_ID_LABEL } from "@/lib/affiliate/platformKind";
import { rescrapeAffiliateProduct, importAffiliateHtml, saveAffiliateProductMeta, removeAffiliateProduct, toggleAffiliateReview, removeAffiliateReview } from "../../actions";
import { ScrapeBadge, STATUS_LABEL, money, Stars } from "../../shared";

interface Opt { id: string; name: string }

export function AffiliateProductDetail({ detail, affiliateUrl, linkWarning, categories, brands, platforms }: {
  detail: Detail;
  affiliateUrl: string;
  /** Ortaklık kimliği eksikse (Amazon tag / Awin / EPN) uyarı; bağlantı o zaman ortaklıksız. */
  linkWarning: string | null;
  categories: { id: string; parentId: string | null; name: string }[];
  brands: Opt[];
  platforms: (Opt & { domain: string; trackingTag: string })[];
}) {
  const router = useRouter();
  const p = detail.product;
  const [form, setForm] = React.useState({ title: p.title, categoryId: p.categoryId ?? "", brandId: p.brandId ?? "", status: p.status });
  const [busy, setBusy] = React.useState<null | "save" | "scrape" | "html" | "delete">(null);
  const [img, setImg] = React.useState(0);
  const [zoom, setZoom] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const catLabels = React.useMemo(() => categoryPathLabels(categories), [categories]);
  const platform = platforms.find((x) => x.id === p.platformId);
  const kind = affiliateKindOf(p.marketplace);
  const isAmazon = kind === "amazon";

  const after = (msg: string) => { toast.success(msg); router.refresh(); };

  const onSave = async () => {
    setBusy("save");
    try {
      const r = await saveAffiliateProductMeta(p.id, { title: form.title, categoryId: form.categoryId || null, brandId: form.brandId || null, status: form.status as "draft" | "ready" | "archived" });
      if (!r.ok) toast.error(r.error); else after("Kaydedildi.");
    } finally { setBusy(null); }
  };

  const onScrape = async () => {
    setBusy("scrape");
    try {
      const r = await rescrapeAffiliateProduct(p.id);
      if (!r.ok) toast.error(r.error);
      else if (r.data?.ok) after(`Güncellendi — ${r.data.reviewsAdded ?? 0} yeni yorum (toplam ${r.data.reviewsTotal ?? 0}).`);
      else { toast.error(r.data?.error ?? "Çekilemedi"); router.refresh(); }
    } finally { setBusy(null); }
  };

  const onHtml = async (file: File) => {
    setBusy("html");
    try {
      const html = await file.text();
      const r = await importAffiliateHtml(p.id, html);
      if (!r.ok) toast.error(r.error);
      else if (r.data?.ok) after(`HTML işlendi — ${r.data.reviewsAdded ?? 0} yeni yorum (toplam ${r.data.reviewsTotal ?? 0}).`);
      else { toast.error(r.data?.error ?? "HTML işlenemedi"); router.refresh(); }
    } catch { toast.error("Dosya okunamadı."); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };

  const onDelete = async () => {
    if (!window.confirm("Bu ürünü ve toplanan yorumlarını silmek istiyor musunuz?")) return;
    setBusy("delete");
    const r = await removeAffiliateProduct(p.id);
    if (!r.ok) { toast.error(r.error); setBusy(null); return; }
    toast.success("Silindi.");
    router.push("/affiliate/products");
  };

  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); toast.success("Kopyalandı."); } catch { toast.error("Kopyalanamadı."); } };

  return (
    <div className="space-y-5">
      {/* Veri toplama durumu */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 py-3">
          <ScrapeBadge status={p.scrapeStatus} error={p.scrapeError} />
          <span className="text-xs text-muted-foreground">
            {p.scrapedAt ? `Son deneme: ${new Date(p.scrapedAt).toLocaleString("tr-TR")}` : "Henüz toplanmadı"}
            {p.scrapeError ? ` — ${p.scrapeError}` : ""}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={onScrape} disabled={!!busy}>
              {busy === "scrape" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yeniden topla
            </Button>
            {isAmazon && <input ref={fileRef} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onHtml(f); }} />}
            {isAmazon && (
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                {busy === "html" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Sayfa HTML&apos;i yükle
              </Button>
            )}
          </div>
          {!isAmazon && <p className="basis-full text-[11px] text-muted-foreground">{PLATFORM_LABEL[kind]} verisi resmi API&apos;den toplanır (sayfa kazınmaz). Ürün açıklaması sitede gösterilmez; yalnız AI içeriğine kaynak olur.</p>}
          {isAmazon && <p className="basis-full text-[11px] text-muted-foreground">
            Amazon engellediyse ya da daha fazla yorum istiyorsanız: ürün sayfasını (veya “Tüm yorumları gör” sayfasını) tarayıcınızda açın,
            <kbd className="mx-1 rounded border px-1">Ctrl/⌘ + S</kbd> ile “Web sayfası, yalnız HTML” olarak kaydedip buradan yükleyin. Yorum sayfalarını tek tek
            yükledikçe yorumlar birikir; aynı yorum iki kez eklenmez.
          </p>}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* Galeri */}
        <Card>
          <CardContent className="space-y-3 py-4">
            {p.images.length ? (
              <>
                <button type="button" onClick={() => setZoom(true)} aria-label="Görseli büyüt" title="Büyütmek için tıklayın"
                  className="flex aspect-square w-full cursor-zoom-in items-center justify-center rounded-md border bg-white p-2">
                  <img src={p.images[img] ?? p.images[0]} alt={p.title} className="max-h-full max-w-full object-contain" />
                </button>
                {zoom && <ImageLightbox images={p.images} startIndex={img} title={p.title} onClose={() => setZoom(false)} />}
                <div className="flex flex-wrap gap-2">
                  {p.images.map((src, i) => (
                    <button key={src} type="button" onClick={() => setImg(i)} aria-label={`Görsel ${i + 1}`}
                      className={`size-14 rounded border bg-white p-0.5 ${i === img ? "ring-2 ring-primary" : ""}`}>
                      <img src={src} alt="" className="size-full object-contain" loading="lazy" />
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">{p.images.length} görsel</p>
              </>
            ) : <div className="flex aspect-square items-center justify-center rounded-md border bg-muted text-sm text-muted-foreground">Görsel yok</div>}
          </CardContent>
        </Card>

        {/* Bilgiler + düzenleme */}
        <Card>
          <CardContent className="space-y-4 py-4">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              <Info label="Fiyat" value={<span className="font-semibold">{money(p.price, p.currency)}</span>} />
              <Info label="Liste fiyatı" value={p.listPrice ? <span className="line-through">{money(p.listPrice, p.currency)}</span> : "—"} />
              <Info label="Puan" value={<Stars value={p.rating} />} />
              <Info label="Değerlendirme" value={p.reviewCount != null ? p.reviewCount.toLocaleString("tr-TR") : "—"} />
              <Info label="Toplanan yorum" value={detail.reviews.length} />
              <Info label={EXTERNAL_ID_LABEL[kind]} value={<span className="font-mono">{p.externalId}</span>} />
              <Info label="Stok durumu" value={p.unavailableSince ? "Satışta değil" : p.availability || "—"} />
              <Info label={kind === "etsy" ? "Etsy mağazası" : `${PLATFORM_LABEL[kind]} markası`} value={p.rawBrand || "—"} />
              <Info label="Platform" value={platform?.name ?? p.marketplace} />
            </dl>

            <div className="space-y-1.5">
              <Label>Affiliate link</Label>
              <div className="flex gap-2">
                <Input readOnly value={affiliateUrl} className="font-mono text-xs" />
                <Button variant="outline" size="sm" onClick={() => copy(affiliateUrl)} title="Kopyala"><Copy className="size-4" /></Button>
                <a href={affiliateUrl} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex h-9 items-center rounded-md border px-3 hover:bg-accent" title="Aç"><ExternalLink className="size-4" /></a>
              </div>
              {!linkWarning ? (
                <p className="text-[11px] text-muted-foreground">Sitedeki {PLATFORM_LABEL[kind]} düğmesi bu linki kullanır; tıklayan ziyaretçi ortaklık kimliğinizle {PLATFORM_LABEL[kind]}&apos;a gider.</p>
              ) : (
                <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="size-3.5 shrink-0" /> {linkWarning}
                  <Link href="/affiliate/platforms" className="underline">Platformlar</Link>&apos;dan ekleyin.
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Ürün adı</Label>
                <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Kategori</Label>
                <SearchSelect value={form.categoryId} onChange={(v) => setForm((f) => ({ ...f, categoryId: v }))} allLabel="— Kategorisiz —" placeholder="— Kategorisiz —"
                  options={categories.map((c) => ({ value: c.id, label: catLabels.get(c.id) ?? c.name, search: c.name }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Marka</Label>
                <SearchSelect value={form.brandId} onChange={(v) => setForm((f) => ({ ...f, brandId: v }))} allLabel="— Markasız —" placeholder="— Markasız —"
                  options={brands.map((b) => ({ value: b.id, label: b.name }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Durum</Label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
                  {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-between gap-2">
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={onDelete} disabled={!!busy}><Trash2 className="size-4" /> Sil</Button>
              <Button onClick={onSave} disabled={!!busy}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {p.reviewInsights && <Insights data={p.reviewInsights} />}

      {p.features.length > 0 && (
        <Section title="Öne çıkan özellikler">
          <ul className="list-disc space-y-1 pl-5 text-sm">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
        </Section>
      )}

      {p.description && (
        <Section title="Açıklama"><p className="whitespace-pre-line text-sm leading-relaxed">{p.description}</p></Section>
      )}

      {p.specs.length > 0 && (
        <Section title="Teknik bilgiler">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>{p.specs.map((s) => <tr key={s.name} className="border-b last:border-0"><th className="w-1/3 py-1.5 pr-4 text-left font-medium text-muted-foreground">{s.name}</th><td className="py-1.5">{s.value}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>
      )}

      {p.videos.length > 0 && (
        <Section title={`Videolar (${p.videos.length})`}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {p.videos.map((v) => (
              <div key={v.url} className="space-y-1.5">
                {/\.mp4(\?|$)/i.test(v.url)
                  ? <video src={v.url} poster={v.thumb} controls preload="none" className="aspect-video w-full rounded-md border bg-black" />
                  : <a href={v.url} target="_blank" rel="noopener noreferrer" className="flex aspect-video w-full items-center justify-center rounded-md border bg-muted bg-cover bg-center text-xs" style={v.thumb ? { backgroundImage: `url(${v.thumb})` } : undefined}><span className="rounded bg-black/60 px-2 py-1 text-white">Akış videosu (HLS) — aç</span></a>}
                {v.title && <p className="line-clamp-2 text-xs text-muted-foreground">{v.title}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Reviews productId={p.id} reviews={detail.reviews} isAmazon={isAmazon} />
    </div>
  );
}

const SENTIMENT: Record<string, { label: string; cls: string }> = {
  positive: { label: "Olumlu", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" },
  negative: { label: "Olumsuz", cls: "border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-300" },
  mixed: { label: "Karışık", cls: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300" },
};

/** Amazon "Müşteriler diyor ki" AI özeti: genel özet + başlıklar (duygu, değinme, başlık özeti, yorum alıntıları). */
function Insights({ data }: { data: AffiliateReviewInsights }) {
  return (
    <Section title="Amazon AI yorum özeti" extra={<span className="text-xs text-muted-foreground">Amazon&apos;un müşteri yorumlarından ürettiği özet; içerik üretiminin ana girdisi</span>}>
      {data.summary && <p className="max-w-[75ch] text-sm leading-relaxed">{data.summary}</p>}
      {data.aspects.length > 0 && (
        <div className="space-y-2">
          {data.aspects.map((a) => {
            const st = SENTIMENT[a.sentiment] ?? SENTIMENT.mixed;
            const posPct = a.mentions && a.positive != null ? Math.round((a.positive / a.mentions) * 100) : null;
            return (
              <details key={a.label} className="group rounded-md border">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                  <span className="font-medium">{a.label}</span>
                  {a.mentions != null && <span className="text-xs tabular-nums text-muted-foreground">{a.mentions.toLocaleString("tr-TR")} değinme{posPct != null ? ` · %${posPct} olumlu` : ""}</span>}
                  <span className="ml-auto text-xs text-muted-foreground group-open:hidden">Ayrıntı</span>
                </summary>
                <div className="space-y-2 border-t px-3 py-2">
                  {a.summary && <p className="text-sm">{a.summary}</p>}
                  {a.snippets.length > 0 && (
                    <ul className="space-y-1.5">
                      {a.snippets.map((sn) => <li key={sn} className="border-l-2 pl-2 text-xs italic text-muted-foreground">“{sn}”</li>)}
                    </ul>
                  )}
                  {a.images.length > 0 && <div className="flex flex-wrap gap-2">{a.images.map((src) => <img key={src} src={src} alt="" className="size-14 rounded border object-cover" loading="lazy" />)}</div>}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="truncate">{value}</dd></div>;
}

function Section({ title, children, extra }: { title: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{title}</h3>{extra}</div>
        {children}
      </CardContent>
    </Card>
  );
}

function Reviews({ productId, reviews: initial, isAmazon }: { productId: string; reviews: AffiliateReviewRow[]; isAmazon: boolean }) {
  const [reviews, setReviews] = React.useState(initial);
  const [filter, setFilter] = React.useState<"all" | "selected" | "positive" | "critical">("all");
  React.useEffect(() => setReviews(initial), [initial]);

  const toggle = async (r: AffiliateReviewRow, v: boolean) => {
    setReviews((rs) => rs.map((x) => (x.id === r.id ? { ...x, isSelected: v } : x)));
    const res = await toggleAffiliateReview(productId, r.id, v);
    if (!res.ok) { toast.error(res.error); setReviews((rs) => rs.map((x) => (x.id === r.id ? { ...x, isSelected: !v } : x))); }
  };
  const remove = async (r: AffiliateReviewRow) => {
    if (!window.confirm("Bu yorum silinsin mi?")) return;
    const res = await removeAffiliateReview(productId, r.id);
    if (!res.ok) toast.error(res.error); else setReviews((rs) => rs.filter((x) => x.id !== r.id));
  };

  const rating = (r: AffiliateReviewRow) => parseFloat(r.rating ?? "") || 0;
  const shown = reviews.filter((r) => filter === "all" || (filter === "selected" ? r.isSelected : filter === "positive" ? rating(r) >= 4 : rating(r) > 0 && rating(r) <= 3));
  const selected = reviews.filter((r) => r.isSelected).length;

  return (
    <Section
      title={`Yorumlar (${reviews.length})`}
      extra={
        <>
          <span className="text-xs text-muted-foreground">{selected} yorum içerikte kullanılacak</span>
          <div className="ml-auto flex gap-1">
            {([["all", "Tümü"], ["selected", "Seçili"], ["positive", "Olumlu (4-5★)"], ["critical", "Eleştirel (1-3★)"]] as const).map(([k, l]) => (
              <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} className="h-7 text-xs" onClick={() => setFilter(k)}>{l}</Button>
            ))}
          </div>
        </>
      }
    >
      {!reviews.length ? (
        <p className="text-sm text-muted-foreground">{isAmazon
          ? <>Henüz yorum toplanmadı. Ürün sayfası yalnız öne çıkan birkaç yorumu taşır; daha fazlası için “Tüm yorumlar” sayfasının HTML&apos;ini yükleyin.</>
          : <>Bu ilan için yorum yok. Etsy ilan yorumları API&apos;den gelir; eBay Browse API tek tek yorum vermez.</>}</p>
      ) : (
        <ul className="divide-y">
          {shown.map((r) => (
            <li key={r.id} className={`flex gap-3 py-3 ${r.isSelected ? "" : "opacity-55"}`}>
              <div className="pt-0.5"><Switch checked={r.isSelected} onCheckedChange={(v) => toggle(r, v)} aria-label="İçerikte kullan" /></div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <Stars value={r.rating} />
                  <span className="font-medium">{r.title || "Başlıksız"}</span>
                  {r.verified && <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400"><ShieldCheck className="size-3.5" /> Doğrulanmış alışveriş</span>}
                  {r.helpfulVotes > 0 && <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"><ThumbsUp className="size-3.5" /> {r.helpfulVotes}</span>}
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed">{r.body}</p>
                {r.images.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.images.map((src) => <a key={src} href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt="" className="size-16 rounded border object-cover" loading="lazy" /></a>)}
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">{[r.author, r.reviewDate].filter(Boolean).join(" · ")}</p>
              </div>
              <Button variant="ghost" size="sm" className="self-start text-muted-foreground hover:text-destructive" onClick={() => remove(r)} title="Yorumu sil"><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
