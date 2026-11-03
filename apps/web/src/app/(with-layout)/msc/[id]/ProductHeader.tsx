"use client";
// Ürün detayı üst bölümü: özet kartı (görsel, kimlik, durum çipleri, fiyat + kâr) ve tek satır işlem çubuğu
// (AI menüsü — hangi modelin kullanılacağıyla, tedarikçi/site menüsü, sitede aç).
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Boxes, Bot, Check, Truck, PenLine, PackagePlus, ChevronDown, Copy, DownloadCloud, ExternalLink, FileSearch, Globe, Layers, Loader2, Lock, RefreshCw, Search, ShoppingBag, Sparkles, Store, Wand2,
} from "lucide-react";
import type { MscRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { fmtTRY } from "@/lib/msc/pricing";
import { aiRouteSummary } from "../../tools/ai/providerActions";

type Chip = { label: React.ReactNode; tone: "success" | "neutral" | "critical" | "warning" | "notice" | "brand"; onClick?: () => void; title?: string };
const TONE: Record<Chip["tone"], React.CSSProperties> = {
  success: { background: "var(--sev-success-soft)", color: "var(--sev-success-fg)" },
  critical: { background: "var(--sev-critical-soft)", color: "var(--sev-critical-fg)" },
  warning: { background: "var(--sev-warning-soft)", color: "var(--sev-warning-fg)" },
  notice: { background: "var(--sev-notice-soft)", color: "var(--sev-notice-fg)" },
  brand: { background: "var(--brand-soft)", color: "var(--brand-strong)" },
  neutral: { background: "var(--muted)", color: "var(--muted-foreground)" },
};

export function ProductHeader(p: {
  msc: MscRow; name: string; brand: string; sku: string; barcode: string; image: string | null; images: string[]; published: boolean; stock: number;
  isManual: boolean; lockedCount: number; orderIncrement: number; repriceActive: boolean; siteCount: number; mpCount: number;
  price: { incVat: number; exVat: number; profit: number; profitPct: number; note: string };
  siteLinks: { name: string; url: string }[];
  ai: { running: boolean; useAnalysis: boolean; progress: number }; onAi: (useAnalysis: boolean) => void; onTab: (t: string) => void;
  supUpdating: boolean; peekLoading: boolean; siteUpdating: boolean; hasWooPub: boolean;
  onSupplierRefresh: () => void; onPeek: () => void; onUpdateFromSite: () => void;
  contentOwner: string; onContentOwner: (v: "" | "pivoxml" | "pivoseo") => void;
  /** Ücretsiz Kargo: çipe tıklayınca anında açılıp kapanır (kaydedilir + sitelere gönderilir). */
  freeShipping: boolean; freeShippingBusy: boolean; onFreeShipping: (on: boolean) => void;
}) {
  const [zoom, setZoom] = React.useState(false);
  const [route, setRoute] = React.useState<{ label: string; free: boolean }[] | null>(null);
  const loadRoute = () => { if (!route) aiRouteSummary("content").then((r) => setRoute(r.steps)).catch(() => setRoute([])); };
  const copy = (v: string, what: string) => { void navigator.clipboard?.writeText(v).then(() => toast.success(`${what} kopyalandı`)); };
  const live = p.siteCount + p.mpCount;
  const chips: Chip[] = [
    live > 0
      ? { label: <><Globe className="size-3" /> {p.siteCount ? `${p.siteCount} sitede` : ""}{p.siteCount && p.mpCount ? " · " : ""}{p.mpCount ? `${p.mpCount} pazaryerinde` : ""} yayında</>, tone: "success", onClick: () => p.onTab(p.siteCount ? "sites" : "pazaryeri"), title: "Yayın durumunu gör" }
      : { label: <><Globe className="size-3" /> {p.published ? "Hiçbir yerde yayında değil" : "Taslak"}</>, tone: "neutral", onClick: () => p.onTab("sites") },
    { label: <><Boxes className="size-3" /> Stok {p.stock.toLocaleString("tr-TR")}</>, tone: p.stock <= 0 ? "critical" : p.msc.minStock != null && p.stock <= p.msc.minStock ? "warning" : "neutral", onClick: () => p.onTab("stok") },
    { label: <><PackagePlus className="size-3" /> Adet artışı {p.orderIncrement.toLocaleString("tr-TR")}</>, tone: p.orderIncrement > 1 ? "brand" : "neutral", onClick: () => p.onTab("stok"),
      title: p.orderIncrement > 1 ? `Sitede bu ürün ${p.orderIncrement}'er adet satılır` : "Tek tek satılır" },
    p.isManual ? { label: "Manuel ürün", tone: "notice", title: "Feed'siz ürün — fiyat/stok sizden yönetilir", onClick: () => p.onTab("kaynaklar") }
      : { label: <><Layers className="size-3" /> {p.msc.supplierName ?? "Tedarikçi"}</>, tone: "neutral", onClick: () => p.onTab("kaynaklar"), title: "Tedarikçi kaynakları" },
    {
      label: <>{p.freeShippingBusy ? <Loader2 className="size-3 animate-spin" /> : <Truck className="size-3" />} Ücretsiz Kargo
        <span aria-hidden className={cn("relative ml-0.5 inline-block h-3 w-5 rounded-full transition-colors", p.freeShipping ? "bg-[var(--sev-success)]" : "bg-muted-foreground/30")}>
          <span className={cn("absolute top-0.5 size-2 rounded-full bg-white transition-all", p.freeShipping ? "left-2.5" : "left-0.5")} />
        </span></>,
      tone: p.freeShipping ? "success" : "neutral",
      onClick: p.freeShippingBusy ? undefined : () => p.onFreeShipping(!p.freeShipping),
      title: p.freeShipping ? "Ücretsiz kargo AÇIK — bu ürünü içeren siparişlerde kargo ücretsiz; feedlerde kargo 0. Kapatmak için tıklayın." : "Ücretsiz kargo kapalı — açmak için tıklayın",
    },
    ...(p.repriceActive ? [{ label: <><Bot className="size-3" /> Otomatik fiyat</>, tone: "brand" as const, onClick: () => p.onTab("rakip"), title: "Rakip fiyatına göre otomatik fiyatlanıyor" }] : []),
    ...(p.lockedCount ? [{ label: <><Lock className="size-3" /> {p.lockedCount} kilitli alan</>, tone: "warning" as const, onClick: () => p.onTab("kilit") }] : []),
  ];

  return (
    <header className="mb-4 rounded-xl border bg-card">
      <div className="flex flex-wrap items-start gap-4 p-4">
        {p.image
          ? <button type="button" onClick={() => setZoom(true)} className="size-16 shrink-0 cursor-zoom-in rounded-lg border bg-white" title="Büyütmek için tıklayın" aria-label="Görseli büyüt">
              {/* eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL */}
              <img src={p.image} alt="" className="size-full rounded-lg object-contain" />
            </button>
          : <button type="button" onClick={() => p.onTab("gorsel")} className="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed text-muted-foreground hover:bg-muted/40" title="Görsel ekle"><Boxes className="size-6" /></button>}
        {zoom && <ImageLightbox images={p.images.length ? p.images : p.image ? [p.image] : []} title={p.name} onClose={() => setZoom(false)} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {p.brand && <span className="font-semibold tracking-wide uppercase">{p.brand}</span>}
            {p.sku && <button type="button" onClick={() => copy(p.sku, "Stok kodu")} className="inline-flex items-center gap-1 font-mono hover:text-foreground" title="Kopyala">SKU {p.sku} <Copy className="size-3" /></button>}
            {p.barcode && <button type="button" onClick={() => copy(p.barcode, "Barkod")} className="inline-flex items-center gap-1 font-mono hover:text-foreground" title="Kopyala">{p.barcode} <Copy className="size-3" /></button>}
          </div>
          <h1 className="mt-0.5 line-clamp-2 text-xl leading-tight font-bold tracking-tight">{p.name || "—"}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((c, i) => (
              <button key={i} type="button" onClick={c.onClick} title={c.title} disabled={!c.onClick}
                className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold whitespace-nowrap transition-opacity hover:opacity-80" style={TONE[c.tone]}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => p.onTab("fiyat")} className="shrink-0 rounded-lg border px-3 py-2 text-right hover:bg-muted/40" title="Fiyatlandırmaya git">
          <div className="text-[11px] text-muted-foreground">Satış fiyatı</div>
          <div className="text-xl leading-6 font-bold tabular-nums">{fmtTRY(p.price.incVat)}</div>
          <div className={cn("text-[11px] font-semibold tabular-nums", p.price.profit < 0 ? "text-[var(--sev-critical)]" : "text-[var(--sev-success)]")}>
            Kâr {fmtTRY(p.price.profit)} · %{p.price.profitPct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}
          </div>
          <div className="text-[10px] text-muted-foreground">{p.price.note}</div>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t bg-muted/20 px-4 py-2">
        <DropdownMenu onOpenChange={(o) => o && loadRoute()}>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" disabled={p.ai.running}>
              {p.ai.running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {p.ai.running ? `AI yazıyor… %${Math.round(p.ai.progress)}` : "AI ile Doldur"} <ChevronDown className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80">
            <DropdownMenuItem onClick={() => p.onAi(false)} className="items-start gap-2.5">
              <Wand2 className="mt-0.5 size-4" />
              <span><span className="block font-medium">Açıklama ve SEO üret</span><span className="text-xs text-muted-foreground">Ürün bilgisiyle kısa/uzun açıklama, meta başlık-açıklama, URL. Hızlı.</span></span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => p.onAi(true)} className="items-start gap-2.5">
              <Search className="mt-0.5 size-4" />
              <span><span className="block font-medium">Önce analiz edip üret</span><span className="text-xs text-muted-foreground">Pazar/anahtar kelime stratejisi çıkarır, içeriği ona göre yazar. Daha kaliteli, biraz daha uzun sürer.</span></span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => p.onTab("analiz")}><Bot className="size-4" /> Ürün analizini görüntüle</DropdownMenuItem>
            <DropdownMenuItem onClick={() => p.onTab("seo")}><Check className="size-4" /> SEO puanını incele</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
              {route === null ? "Model sırası yükleniyor…" : route.length
                ? <>Kullanılacak: <b className="text-foreground">{route[0].label}</b>{route[0].free && " (ücretsiz)"}{route.length > 1 && <> · yedek {route.length - 1} model</>}</>
                : "Kullanılacak: Entegrasyonlar'daki aktif model"}
              <Link href="/tools/ai?tab=free" className="ml-1 text-[var(--link)] hover:underline">Sırayı yönet</Link>
            </DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>

        {!p.isManual && p.msc.feedId ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" disabled={p.supUpdating || p.peekLoading}>
                {p.supUpdating || p.peekLoading ? <Loader2 className="size-4 animate-spin" /> : <DownloadCloud className="size-4" />} Tedarikçi <ChevronDown className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuItem onClick={p.onSupplierRefresh} className="items-start gap-2.5"><RefreshCw className="mt-0.5 size-4" /><span><span className="block font-medium">Tedarikçiden güncelle</span><span className="text-xs text-muted-foreground">Seçtiğin alanları feed'den şimdi çek, sitelere gönder.</span></span></DropdownMenuItem>
              <DropdownMenuItem onClick={p.onPeek} className="items-start gap-2.5"><FileSearch className="mt-0.5 size-4" /><span><span className="block font-medium">Tedarikçi XML'ini incele</span><span className="text-xs text-muted-foreground">Canlı XML'deki ham fiyat/stok ve nasıl çözüldüğü.</span></span></DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => p.onTab("kaynaklar")}><Layers className="size-4" /> Tedarikçi kaynakları</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : p.hasWooPub ? (
          <Button type="button" size="sm" variant="outline" disabled={p.siteUpdating} onClick={p.onUpdateFromSite} title="Ad/açıklama/görsel/SEO'yu sitedeki güncel haliyle al (fiyat/stok korunur)">
            {p.siteUpdating ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Siteden güncelle
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => p.onTab("kaynaklar")}><Layers className="size-4" /> Tedarikçiye bağla</Button>
        )}

        {p.siteLinks.length === 1 ? (
          <Button type="button" size="sm" variant="ghost" asChild><a href={p.siteLinks[0].url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" /> Sitede aç</a></Button>
        ) : p.siteLinks.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="ghost"><ExternalLink className="size-4" /> Sitede aç <ChevronDown className="size-3.5" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {p.siteLinks.map((l) => <DropdownMenuItem key={l.url} asChild><a href={l.url} target="_blank" rel="noopener noreferrer"><Store className="size-4" /> {l.name}</a></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={() => p.onTab(p.siteCount || !p.mpCount ? "sites" : "pazaryeri")}><ShoppingBag className="size-4" /> Yayın yönetimi</Button>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground"
          title="Ad, açıklama ve meta alanlarını kim yönetsin? Tüm sitelerde geçerli ve site ayarının önüne geçer. Yalnız PivoSEO Companion kurulu sitelerde etkilidir; değişiklik “Kaydet” ile uygulanır.">
          <PenLine className="size-3.5" /> İçerik sahibi
          <select value={p.contentOwner} onChange={(e) => p.onContentOwner(e.target.value as "" | "pivoxml" | "pivoseo")}
            className="h-7 rounded-md border border-input bg-card px-2 text-xs text-foreground">
            <option value="">Site ayarı (varsayılan: pivoxml)</option>
            <option value="pivoxml">pivoxml yönetsin — PivoSEO atlar</option>
            <option value="pivoseo">PivoSEO yönetsin — pivoxml yalnız fiyat/stok</option>
          </select>
        </label>
      </div>
    </header>
  );
}
