"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Loader2, Plus, RefreshCw, Trash2, ExternalLink, CheckCircle2, AlertTriangle, Video, Sparkles, Layers, CornerDownRight, Send, PenLine, Pencil,
} from "lucide-react";
import type { AffiliateListFacets, AffiliateProductGridRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import type { ImportResult } from "@/lib/affiliate/importProduct";
import { affiliateKindOf, PLATFORM_LABEL, EXTERNAL_ID_LABEL } from "@/lib/affiliate/platformKind";
import {
  importAffiliateLink, expandAffiliateListingAction, rescrapeAffiliateProduct, removeAffiliateProduct,
  fetchAffiliateProductsPage, fetchAffiliateProductIds, bulkUpdateAffiliateProductsAction,
} from "../actions";
import { ScrapeBadge, StatusBadge, money, Stars, textareaCls } from "../shared";
import { useGridFilters, SelectionBar, useBatch, fmtDate, Field, CategorySelect, BrandSelect, selectCls, NEW_CONTENT_HANDOFF_KEY } from "../gridKit";
import { ProductFilterFields, EMPTY_PRODUCT_DRAFT, toProductFilters, type ProductDraft } from "./ProductFilterPanel";
import { PublishDialog, type SiteOpt } from "../publications/PublicationsManager";

/** Varsayılan gizli sütunlar (Sütunlar panelinden açılır; seçim tarayıcıda hatırlanır). */
const HIDDEN = { marketplace: false, reviewCount: false, clicks: false, created: false, updated: false, scraped: false };

export function AffiliateProductsManager({ facets, sites }: { facets: AffiliateListFacets; sites: SiteOpt[] }) {
  const router = useRouter();
  const f = useGridFilters<ProductDraft>("affiliate:grid:products", EMPTY_PRODUCT_DRAFT);
  const eff = React.useMemo(() => toProductFilters(f.applied), [f.applied]);
  const [addOpen, setAddOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [publishIds, setPublishIds] = React.useState<string[] | null>(null);
  const [editIds, setEditIds] = React.useState<string[] | null>(null);
  const batch = useBatch();

  const onRescrape = async (row: AffiliateProductGridRow) => {
    setBusyId(row.id);
    try {
      const r = await rescrapeAffiliateProduct(row.id);
      if (!r.ok) toast.error(r.error);
      else if (r.data?.ok) toast.success(`Güncellendi — ${r.data.reviewsTotal ?? 0} yorum.`);
      else toast.error(r.data?.error ?? "Çekilemedi");
      f.reload();
    } finally { setBusyId(null); }
  };

  const onDelete = async (row: AffiliateProductGridRow) => {
    if (!(await confirmDialog({ text: `"${row.title || row.externalId}" ürününü ve toplanan yorumlarını silmek istiyor musunuz? Sitelerdeki yayınları önce sitede çöpe atılır.`, danger: true, confirmText: "Sil" }))) return;
    setBusyId(row.id);
    try {
      const r = await removeAffiliateProduct(row.id);
      if (!r.ok) toast.error(r.error); else { toast.success("Silindi."); f.reload(); }
    } finally { setBusyId(null); }
  };

  const bulkRescrape = async () => {
    const res = await batch.run("Yeniden toplanıyor", selIds, async (id) => {
      const r = await rescrapeAffiliateProduct(id);
      if (!r.ok) return r.error;
      return r.data?.ok ? null : (r.data?.error ?? "Çekilemedi");
    });
    if (res.errors.length) toast.warning(`${res.ok} ürün güncellendi, ${res.errors.length} hata — ${res.errors.slice(0, 3).join(" · ")}`);
    else toast.success(`${res.ok} ürün güncellendi.`);
    setSelIds([]); f.reload();
  };
  const bulkDelete = async () => {
    if (!(await confirmDialog({ text: `${selIds.length} ürün ve yorumları silinsin mi? Sitelerdeki yayınları önce sitede çöpe atılır; kaldırılamayan site olursa o ürün silinmez.`, danger: true, confirmText: "Sil" }))) return;
    const res = await batch.run("Siliniyor", selIds, async (id) => { const r = await removeAffiliateProduct(id); return r.ok ? null : r.error; });
    if (res.errors.length) toast.warning(`${res.ok} ürün silindi, ${res.errors.length} silinemedi — ${res.errors.slice(0, 2).join(" · ")}`);
    else toast.success(`${res.ok} ürün silindi.`);
    setSelIds([]); f.reload();
  };
  const toNewContent = () => {
    try { sessionStorage.setItem(NEW_CONTENT_HANDOFF_KEY, JSON.stringify(selIds)); } catch { /* yok say */ }
    router.push("/affiliate/contents/new?secim=1");
  };

  const columns = React.useMemo<ColumnDef<AffiliateProductGridRow, unknown>[]>(() => [
    {
      id: "title", header: "Ürün", enableSorting: true, enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <Link href={`/affiliate/products/${r.id}`} className="flex min-w-[260px] max-w-[460px] items-center gap-3 hover:underline">
          {r.image
            ? <img src={r.image} alt="" className="size-11 shrink-0 rounded border bg-white object-contain" loading="lazy" />
            : <div className="size-11 shrink-0 rounded border bg-muted" />}
          <span className="min-w-0">
            <span className="line-clamp-2 text-sm font-medium">{r.title || <span className="text-muted-foreground">{r.externalId} — bilgi bekleniyor</span>}</span>
            {r.primaryId ? (
              <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground" title="Bu ürün başka bir ürünün teklifi: sitede ana ürünün sayfasında platform düğmesi olarak görünür">
                <CornerDownRight className="size-3" /> Teklif · {r.primaryTitle || "ana ürün"}
              </span>
            ) : r.offerCount > 0 ? (
              <span className="mt-0.5 flex items-center gap-1 text-[11px] text-violet-700 dark:text-violet-300"><Layers className="size-3" /> +{r.offerCount} platform</span>
            ) : null}
          </span>
        </Link>
      ),
    },
    { id: "asin", header: "Kimlik", enableSorting: true, cell: ({ row: { original: r } }) => <span className="font-mono text-xs" title={EXTERNAL_ID_LABEL[affiliateKindOf(r.marketplace)]}>{r.externalId}</span> },
    { id: "platform", header: "Platform", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{r.platformName ?? PLATFORM_LABEL[affiliateKindOf(r.marketplace)]}</span> },
    { id: "marketplace", header: "Pazar / ülke", enableSorting: false, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap font-mono text-xs">{r.marketplace}</span> },
    { id: "brand", header: "Marka", enableSorting: true, cell: ({ row: { original: r } }) => r.brandName ?? <span className="text-muted-foreground">—</span> },
    { id: "category", header: "Kategori", enableSorting: true, cell: ({ row: { original: r } }) => r.categoryName ? <span className="block max-w-[200px] truncate" title={r.categoryName}>{r.categoryName}</span> : <span className="text-muted-foreground">—</span> },
    { id: "price", header: "Fiyat", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap tabular-nums">{money(r.price, r.currency)}</span> },
    { id: "rating", header: "Puan", enableSorting: true, cell: ({ row: { original: r } }) => <Stars value={r.rating} /> },
    { id: "reviewCount", header: "Platformdaki değerlendirme", enableSorting: true, cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.reviewCount?.toLocaleString("tr-TR") ?? "—"}</span> },
    {
      id: "reviews", header: "Yorum", enableSorting: true,
      cell: ({ row: { original: r } }) => <span className="tabular-nums" title="Toplanan / platformdaki toplam değerlendirme">{r.savedReviews}{r.reviewCount != null ? <span className="text-muted-foreground"> / {r.reviewCount.toLocaleString("tr-TR")}</span> : null}</span>,
    },
    { id: "insights", header: "AI özet", enableSorting: true, cell: ({ row: { original: r } }) => r.hasInsights ? <Sparkles className="size-4 text-violet-600" aria-label="AI yorum özeti var" /> : <span className="text-muted-foreground">—</span> },
    { id: "videos", header: "Video", enableSorting: true, cell: ({ row: { original: r } }) => r.videoCount ? <span className="inline-flex items-center gap-1"><Video className="size-3.5" />{r.videoCount}</span> : <span className="text-muted-foreground">—</span> },
    {
      id: "content", header: "İçerik", enableSorting: true,
      cell: ({ row: { original: r } }) => r.contents.length ? (
        <div className="flex max-w-[180px] flex-wrap gap-1">
          {r.contents.map((c) => (
            <Badge key={c.kind + c.lang} variant="secondary" className="gap-1 text-[10px]" title={`${c.kind === "page" ? "Site içeriği" : "YouTube paketi"} · ${c.edited ? "elle düzenlendi" : "AI üretimi"}`}>
              {c.kind === "page" ? "Site" : "YT"} {c.lang.toUpperCase()}{c.edited && <PenLine className="size-3" />}
            </Badge>
          ))}
        </div>
      ) : <span className="text-muted-foreground">—</span>,
    },
    {
      id: "sites", header: "Sitelerde", enableSorting: true,
      cell: ({ row: { original: r } }) => r.sitesPublished || r.sitesError
        ? <span className="whitespace-nowrap tabular-nums">{r.sitesPublished}{r.sitesError ? <span className="text-destructive" title="Hatalı yayın"> · {r.sitesError} hata</span> : null}</span>
        : <span className="text-muted-foreground">—</span>,
    },
    { id: "clicks", header: "Tıklama (30 gün)", enableSorting: true, cell: ({ row: { original: r } }) => <span className="tabular-nums">{r.clicks30 || "—"}</span> },
    {
      id: "scrape", header: "Veri", enableSorting: true,
      cell: ({ row: { original: r } }) => r.unavailableSince
        ? <Badge variant="secondary" className="bg-amber-500/10 text-amber-800 dark:text-amber-300" title={`${PLATFORM_LABEL[affiliateKindOf(r.marketplace)]} üzerinde satışta değil (${fmtDate(r.unavailableSince)} itibarıyla)`}>Satışta değil</Badge>
        : <ScrapeBadge status={r.scrapeStatus} error={r.scrapeError} />,
    },
    { id: "status", header: "Durum", enableSorting: true, cell: ({ row: { original: r } }) => <StatusBadge status={r.status} /> },
    { id: "created", header: "Eklenme", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.createdAt) },
    { id: "updated", header: "Güncellenme", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.updatedAt) },
    { id: "scraped", header: "Son toplama", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.scrapedAt) },
    {
      id: "actions", header: "", enableSorting: false, enableHiding: false, meta: { label: "İşlemler" },
      cell: ({ row: { original: r } }) => (
        <div className="flex items-center justify-end gap-1">
          <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" title={`${PLATFORM_LABEL[affiliateKindOf(r.marketplace)]} sayfasını aç`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLink className="size-4" /></a>
          <Button variant="ghost" size="sm" title="Yeniden topla" onClick={() => onRescrape(r)} disabled={busyId === r.id}>
            {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          </Button>
          <Button variant="ghost" size="sm" title="Sil" onClick={() => onDelete(r)} disabled={busyId === r.id} className="text-destructive hover:text-destructive"><Trash2 className="size-4" /></Button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [busyId]);

  return (
    <>
      {batch.banner}
      <SelectionBar count={selIds.length} onClear={() => { setSelIds([]); f.reload(); }}>
        <Button size="sm" variant="outline" disabled={batch.busy} onClick={toNewContent}><Sparkles className="size-4 text-[var(--brand)]" /> İçerik üret ({selIds.length})</Button>
        <Button size="sm" variant="outline" disabled={batch.busy || !sites.length} onClick={() => setPublishIds([...selIds])}><Send className="size-4" /> Siteye yayınla ({selIds.length})</Button>
        <Button size="sm" variant="outline" disabled={batch.busy} onClick={() => setEditIds([...selIds])}><Pencil className="size-4" /> Toplu düzenle ({selIds.length})</Button>
        <Button size="sm" variant="outline" disabled={batch.busy} onClick={bulkRescrape}><RefreshCw className="size-4" /> Yeniden topla ({selIds.length})</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={batch.busy} onClick={bulkDelete}><Trash2 className="size-4" /> Sil ({selIds.length})</Button>
      </SelectionBar>
      <DataGrid<AffiliateProductGridRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchAffiliateProductsPage(q, eff)}
        getRowId={(r) => r.id}
        enableSelection
        onSelectionChange={setSelIds}
        onSelectAllMatching={(search) => fetchAffiliateProductIds(eff, search)}
        reloadKey={f.reloadKey}
        defaultSort={[{ id: "created", desc: true }]}
        defaultColumnVisibility={HIDDEN}
        searchPlaceholder="Ürün, ASIN / ilan no, marka, kategori ya da platform ara…"
        filtersSlot={<ProductFilterFields draft={f.draft} set={f.set} facets={facets} />}
        onApplyFilters={() => f.apply()}
        onClearFilters={f.clear}
        activeFilterCount={f.activeCount}
        toolbarLeft={<Button size="sm" onClick={() => setAddOpen(true)}><Plus className="size-4" /> Ürün ekle</Button>}
        toolbarExtra={({ resetPage }) => (
          <>
            <Button size="sm" variant={f.applied.content === "none" ? "default" : "outline"} title="Henüz içeriği olmayan ürünler"
              onClick={() => { const d = { ...f.applied, content: f.applied.content === "none" ? "" : "none" }; f.setDraft(d); f.apply(d); resetPage(); }}>İçeriği olmayanlar</Button>
            <Button size="sm" variant={f.applied.publication === "none" ? "default" : "outline"} title="Hiçbir sitede yayında olmayan ürünler"
              onClick={() => { const d = { ...f.applied, publication: f.applied.publication === "none" ? "" : "none", channelId: "" }; f.setDraft(d); f.apply(d); resetPage(); }}>Yayında olmayanlar</Button>
            <Button size="sm" variant={f.applied.unavailable === "yes" ? "default" : "outline"}
              onClick={() => { const d = { ...f.applied, unavailable: f.applied.unavailable === "yes" ? "" : "yes" }; f.setDraft(d); f.apply(d); resetPage(); }}>Satışta değil</Button>
          </>
        )}
      />
      {addOpen && <AddLinksModal onClose={() => setAddOpen(false)} onDone={async () => f.reload()} />}
      {publishIds && <PublishDialog sites={sites} facets={facets} presetProductIds={publishIds} onClose={() => setPublishIds(null)} onDone={async () => { setSelIds([]); f.reload(); }} />}
      {editIds && <BulkEditModal ids={editIds} facets={facets} onClose={() => setEditIds(null)} onDone={() => { setSelIds([]); f.reload(); }} />}
    </>
  );
}

/** Toplu düzenleme: durum / kategori / marka (boş bırakılan alan değişmez). */
function BulkEditModal({ ids, facets, onClose, onDone }: { ids: string[]; facets: AffiliateListFacets; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = React.useState("");
  const [cat, setCat] = React.useState<{ mode: "" | "set" | "clear"; id: string }>({ mode: "", id: "" });
  const [brand, setBrand] = React.useState<{ mode: "" | "set" | "clear"; id: string }>({ mode: "", id: "" });
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    const patch: { status?: "draft" | "ready" | "archived"; categoryId?: string | null; brandId?: string | null } = {};
    if (status) patch.status = status as "draft" | "ready" | "archived";
    if (cat.mode === "set" && cat.id) patch.categoryId = cat.id;
    if (cat.mode === "clear") patch.categoryId = null;
    if (brand.mode === "set" && brand.id) patch.brandId = brand.id;
    if (brand.mode === "clear") patch.brandId = null;
    if (!Object.keys(patch).length) { toast.error("Değiştirilecek bir alan seçin."); return; }
    setBusy(true);
    try {
      const r = await bulkUpdateAffiliateProductsAction(ids, patch);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`${r.data ?? 0} ürün güncellendi. Sitelerdeki sayfalar bir sonraki gönderimde güncellenir.`);
      onDone(); onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={busy ? () => {} : onClose} title={`Toplu düzenle — ${ids.length} ürün`}>
      <div className="space-y-4">
        <Field label="Durum">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
            <option value="">— Değiştirme —</option><option value="draft">Taslak</option><option value="ready">Hazır</option><option value="archived">Arşiv</option>
          </select>
        </Field>
        <Field label="Kategori">
          <select value={cat.mode} onChange={(e) => setCat({ ...cat, mode: e.target.value as "" | "set" | "clear" })} className={selectCls}>
            <option value="">— Değiştirme —</option><option value="set">Şu kategoriye ata</option><option value="clear">Kategoriyi kaldır</option>
          </select>
          {cat.mode === "set" && <CategorySelect facets={facets} value={cat.id} onChange={(v) => setCat({ ...cat, id: v })} all="Kategori seçin" />}
        </Field>
        <Field label="Marka">
          <select value={brand.mode} onChange={(e) => setBrand({ ...brand, mode: e.target.value as "" | "set" | "clear" })} className={selectCls}>
            <option value="">— Değiştirme —</option><option value="set">Şu markaya ata</option><option value="clear">Markayı kaldır</option>
          </select>
          {brand.mode === "set" && <BrandSelect facets={facets} value={brand.id} onChange={(v) => setBrand({ ...brand, id: v })} all="Marka seçin" />}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={save} disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
        </div>
      </div>
    </Modal>
  );
}

function AddLinksModal({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [text, setText] = React.useState("");
  const [max, setMax] = React.useState(20);
  const [busy, setBusy] = React.useState(false);
  const [phase, setPhase] = React.useState("");
  const [results, setResults] = React.useState<(ImportResult & { url: string })[] | null>(null);
  const stop = React.useRef(false);
  const lines = [...new Set(text.split(/[\s,]+/).filter((s) => /^https?:\/\//i.test(s)))];
  const listing = (u: string) => /amazon\.[a-z.]+\/(s|b|gp\/bestsellers|gp\/new-releases|gp\/movers-and-shakers|gp\/most-wished-for|zgbs|stores)(\/|\?|$)|[?&](k|node)=/i.test(u) && !/\/(dp|gp\/product)\//i.test(u);

  const submit = async () => {
    setBusy(true); stop.current = false; setResults([]);
    try {
      // 1) Liste linklerini ürün linklerine aç.
      const links: string[] = [];
      for (const l of lines) {
        if (!listing(l)) { links.push(l); continue; }
        setPhase(`Liste okunuyor: ${l.slice(0, 60)}…`);
        const r = await expandAffiliateListingAction(l, max);
        if (r.ok) links.push(...(r.data ?? []));
        else setResults((x) => [...(x ?? []), { ok: false, error: r.error, url: l }]);
      }
      const uniq = [...new Set(links)].slice(0, 200);
      // 2) Ürünleri tek tek ekle.
      for (let i = 0; i < uniq.length; i++) {
        if (stop.current) break;
        setPhase(`Ürün ${i + 1}/${uniq.length} toplanıyor…`);
        const r = await importAffiliateLink(uniq[i]);
        const res: ImportResult & { url: string } = r.ok ? { ...(r.data ?? { ok: false }), url: uniq[i] } : { ok: false, error: r.error, url: uniq[i] };
        setResults((x) => [...(x ?? []), res]);
      }
      await onDone();
    } catch { toast.error("İçe aktarma başarısız."); }
    finally { setBusy(false); setPhase(""); }
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Ürün ekle — Amazon, Etsy, eBay">
      <div className="space-y-3">
        {!results?.length && !busy ? (
          <>
            <div className="space-y-1.5">
              <Label>Ürün ya da liste linkleri</Label>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={textareaCls}
                placeholder={"https://www.amazon.com/dp/B0XXXXXXXX\nhttps://www.amazon.com/s?k=coffee+maker\nhttps://www.etsy.com/listing/1234567890/…\nhttps://www.ebay.com/itm/204123456789"} />
              <p className="text-[11px] text-muted-foreground">
                Her satıra bir link. Amazon ürün linki (…/dp/ASIN, amzn.to) tek ürünü; Amazon arama, kategori ya da çok satanlar linki sayfadaki
                ürünleri (sponsorlu sonuçlar hariç) ekler; ABD/Kanada/Meksika/Brezilya için scrape.do gerekir. Etsy ilan linki (…/listing/&lt;no&gt;,
                etsy.me) ve eBay ilan linki (…/itm/&lt;no&gt;, ebay.us) resmi API&apos;lerle toplanır; Platformlar&apos;da anahtarları kayıtlı olmalı.
                Aynı ürün zaten ekliyse bilgisi güncellenir. Aynı ürünün başka platformdaki karşılığını ürün detayındaki “Platformlar” bölümünden bağlayın.
              </p>
            </div>
            <div className="flex items-center gap-2 text-sm">Liste linki başına en çok <Input type="number" min={1} max={50} value={max} onChange={(e) => setMax(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="h-8 w-20" /> ürün</div>
          </>
        ) : (
          <ul className="max-h-[50vh] space-y-2 overflow-auto">
            {(results ?? []).map((r, i) => (
              <li key={(r.id ?? r.url) + i} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.title || (r.id ? "Ürün kaydedildi, bilgi alınamadı" : r.url)}</div>
                  <div className="text-xs text-muted-foreground">{r.ok ? `${r.created ? "Yeni ürün" : "Güncellendi"} · ${r.reviewsTotal ?? 0} yorum${r.via === "scrapedo" ? " · scrape.do" : r.via === "api" ? " · resmi API" : ""}` : r.error}</div>
                </div>
                {r.id && <Link href={`/affiliate/products/${r.id}`} className="shrink-0 text-xs text-primary underline">Aç</Link>}
              </li>
            ))}
          </ul>
        )}
        {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> {phase}</p>}
        <div className="flex justify-end gap-2">
          {busy ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button> : results?.length ? (
            <>
              <Button variant="outline" onClick={() => { setResults(null); setText(""); }}>Başka ekle</Button>
              <Button onClick={onClose}>Kapat</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>Vazgeç</Button>
              <Button onClick={submit} disabled={!lines.length}><Plus className="size-4" /> Ekle</Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
