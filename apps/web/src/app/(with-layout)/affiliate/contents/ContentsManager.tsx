"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Sparkles, Trash2, PenLine, Pencil, RefreshCw, ExternalLink } from "lucide-react";
import type { AffiliateContentGridRow, AffiliateListFacets, AffiliateContentFilters } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { CONTENT_LANGS } from "@/lib/affiliate/content";
import { ARTICLE_KIND_LABEL } from "@/lib/affiliate/articles";
import {
  fetchAffiliateContentsPage, fetchAffiliateContentIds, deleteAffiliateContentItemsAction, generateAffiliateContentAction, generateAffiliateArticleAction,
} from "../actions";
import { useGridFilters, compact, Field, Sel, DateRange, CategorySelect, BrandSelect, SelectionBar, useBatch, fmtDate, fmtDateTime } from "../gridKit";
import { VIDEO_STATUS } from "./ProductContentSummary";

interface Draft { [k: string]: string; scope: string; kind: string; lang: string; edited: string; platform: string; categoryId: string; brandId: string; onSite: string; channelId: string; dateFrom: string; dateTo: string }
const EMPTY: Draft = { scope: "", kind: "", lang: "", edited: "", platform: "", categoryId: "", brandId: "", onSite: "", channelId: "", dateFrom: "", dateTo: "" };
const langLabel = (c: string) => CONTENT_LANGS.find((l) => l.code === c)?.label ?? c;
const SITE_STATUS: Record<string, string> = { published: "yayında", draft: "taslak", error: "hata" };
export const editHref = (r: AffiliateContentGridRow) => (r.source === "article" ? `/affiliate/contents/articles/${r.rawId}` : `/affiliate/contents/product/${r.productId}?tur=${r.kind}&dil=${r.lang}`);

export function ContentsManager({ facets }: { facets: AffiliateListFacets }) {
  const f = useGridFilters<Draft>("affiliate:grid:contents", EMPTY);
  const eff = React.useMemo(() => compact(f.applied) as AffiliateContentFilters, [f.applied]);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [rowsById, setRowsById] = React.useState<Record<string, AffiliateContentGridRow>>({});
  const batch = useBatch();

  const removeOne = async (r: AffiliateContentGridRow) => {
    const onSite = r.source === "article" && r.sites.length ? " Sitelerdeki yazı(lar) önce sitede çöpe atılır." : "";
    if (!(await confirmDialog({ text: `“${r.title || ARTICLE_KIND_LABEL[r.kind]}” içeriği silinsin mi?${onSite}`, danger: true, confirmText: "Sil" }))) return;
    const res = await deleteAffiliateContentItemsAction([r.id]);
    if (!res.ok) toast.error(res.error);
    else if (res.data?.failed.length) toast.error(res.data.failed.join(" · "));
    else toast.success("Silindi.");
    f.reload();
  };
  const bulkDelete = async () => {
    if (!(await confirmDialog({ text: `${selIds.length} içerik silinsin mi? Sitede yayındaki yazılar önce sitede çöpe atılır; ürün inceleme sayfaları sitede kalır (içerik bir sonraki gönderimde boşalmaz, yalnız panelden silinir).`, danger: true, confirmText: "Sil" }))) return;
    const res = await deleteAffiliateContentItemsAction(selIds);
    if (!res.ok) toast.error(res.error);
    else if (res.data?.failed.length) toast.warning(`${res.data.deleted} silindi; ${res.data.failed.length} silinemedi — ${res.data.failed[0]}`);
    else toast.success(`${res.data?.deleted ?? 0} içerik silindi.`);
    setSelIds([]); f.reload();
  };
  const bulkRegenerate = async () => {
    if (!(await confirmDialog({ text: `${selIds.length} içerik yapay zekâyla yeniden üretilsin mi? Her içerik 1 AI isteği harcar. Elle düzenlediğiniz içerikler ATLANIR (düzenlemeleriniz korunur).`, confirmText: "Yeniden üret" }))) return;
    const res = await batch.run("Yeniden üretiliyor", selIds, async (id) => {
      const r = rowsById[id];
      if (!r) return "Satır bulunamadı (sayfayı yenileyin).";
      if (r.edited) return `${r.title.slice(0, 40)}: elle düzenlendiği için atlandı`;
      if (r.source === "article") {
        const g = await generateAffiliateArticleAction({ id: r.rawId, kind: r.kind, lang: r.lang, productIds: r.products.map((p) => p.id), options: {} });
        if (!g.ok) return g.error;
        return g.data?.ok ? null : (g.data?.error ?? "Üretilemedi");
      }
      const g = await generateAffiliateContentAction(r.productId!, r.lang, r.kind as "page" | "youtube");
      if (!g.ok) return g.error;
      return g.data?.ok ? null : (g.data?.error ?? "Üretilemedi");
    });
    if (res.errors.length) toast.warning(`${res.ok} içerik üretildi; ${res.errors.length} atlandı/hata — ${res.errors.slice(0, 2).join(" · ")}`);
    else toast.success(`${res.ok} içerik yeniden üretildi.`);
    setSelIds([]); f.reload();
  };

  const columns = React.useMemo<ColumnDef<AffiliateContentGridRow, unknown>[]>(() => [
    {
      id: "title", header: "İçerik", enableSorting: true, enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <Link href={editHref(r)} className="flex min-w-[240px] max-w-[440px] items-center gap-3 hover:underline">
          {r.image ? <img src={r.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-10 shrink-0 rounded border bg-muted" />}
          <span className="line-clamp-2 text-sm font-medium">{r.title || <span className="text-muted-foreground">(başlıksız)</span>}</span>
        </Link>
      ),
    },
    {
      id: "kind", header: "Tür", enableSorting: true,
      cell: ({ row: { original: r } }) => (
        <div className="space-y-0.5">
          <Badge variant={r.source === "article" ? "default" : "secondary"} className="whitespace-nowrap">{ARTICLE_KIND_LABEL[r.kind] ?? r.kind}</Badge>
          <span className="block text-[11px] text-muted-foreground">{r.source === "article" ? "Blog yazısı" : r.kind === "page" ? "Ürün sayfası" : "Video senaryosu"}</span>
        </div>
      ),
    },
    {
      id: "words", header: "Kelime", enableSorting: false,
      cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm tabular-nums">{r.wordCount != null ? r.wordCount.toLocaleString("tr-TR") : "—"}</span>,
    },
    {
      id: "video", header: "Video", enableSorting: false,
      cell: ({ row: { original: r } }) => {
        const v = r.videoStatus ? VIDEO_STATUS[r.videoStatus] : null;
        return (
          <div className="flex flex-wrap gap-1 text-[11px]">
            {v && <span className={`whitespace-nowrap rounded px-1.5 py-0.5 ${v.cls}`}>{v.label}</span>}
            {r.source === "article" && r.hasYoutube && <span className="whitespace-nowrap rounded bg-red-500/10 px-1.5 py-0.5 text-red-700 dark:text-red-400">YouTube senaryosu</span>}
            {!v && !(r.source === "article" && r.hasYoutube) && <span className="text-muted-foreground">—</span>}
          </div>
        );
      },
    },
    { id: "lang", header: "Dil", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{langLabel(r.lang)}</span> },
    {
      id: "products", header: "Ürün(ler)", enableSorting: true,
      cell: ({ row: { original: r } }) => (
        <div className="max-w-[260px] space-y-0.5 text-xs">
          {r.products.slice(0, 3).map((p) => <Link key={p.id} href={`/affiliate/products/${p.id}`} className="block truncate hover:underline" title={p.title}>{p.title || "—"}</Link>)}
          {r.products.length > 3 && <span className="text-muted-foreground">+{r.products.length - 3} ürün</span>}
        </div>
      ),
    },
    {
      id: "sites", header: "Sitede", enableSorting: false,
      cell: ({ row: { original: r } }) => r.kind === "youtube" ? <span className="text-xs text-muted-foreground">—</span> : r.sites.length ? (
        <div className="flex max-w-[220px] flex-wrap gap-1">
          {r.sites.map((s) => (
            <Badge key={s.channelId} variant="secondary" className={s.status === "error" ? "bg-red-500/10 text-red-700 dark:text-red-400" : s.status === "draft" ? "bg-amber-500/10 text-amber-800" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"}>
              {s.link ? <a href={s.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">{s.name}<ExternalLink className="size-3" /></a> : s.name}
              {s.status !== "published" ? ` · ${SITE_STATUS[s.status] ?? s.status}` : ""}
            </Badge>
          ))}
        </div>
      ) : <span className="text-xs text-muted-foreground">Yayında değil</span>,
    },
    { id: "edited", header: "Kaynak", enableSorting: true, cell: ({ row: { original: r } }) => r.edited ? <span className="inline-flex items-center gap-1 text-xs"><PenLine className="size-3.5" /> Elle düzenlendi</span> : <span className="text-xs text-muted-foreground">AI üretimi</span> },
    { id: "model", header: "Model", enableSorting: true, cell: ({ row: { original: r } }) => <span className="font-mono text-[11px]">{r.model ?? "—"}</span> },
    { id: "created", header: "Oluşturulma", enableSorting: true, cell: ({ row: { original: r } }) => fmtDate(r.createdAt) },
    { id: "updated", header: "Güncellenme", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-xs">{fmtDateTime(r.updatedAt)}</span> },
    {
      id: "actions", header: "", enableSorting: false, enableHiding: false, meta: { label: "İşlemler" },
      cell: ({ row: { original: r } }) => (
        <div className="flex justify-end gap-1">
          <Link href={editHref(r)} title="Düzenle / yayınla" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-4" /></Link>
          <Button variant="ghost" size="sm" title="Sil" className="text-destructive hover:text-destructive" onClick={() => removeOne(r)}><Trash2 className="size-4" /></Button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], []);

  const d = f.draft;
  const filtersSlot = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tür"><Sel value={d.kind} onChange={(v) => { f.set("kind", v); f.set("scope", ""); }} options={Object.entries(ARTICLE_KIND_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Dil"><Sel value={d.lang} onChange={(v) => f.set("lang", v)} options={CONTENT_LANGS.map((l) => ({ value: l.code, label: l.label + (facets.contentLangs.includes(l.code) ? " ✓" : "") }))} /></Field>
        <Field label="Kaynak"><Sel value={d.edited} onChange={(v) => f.set("edited", v)} options={[{ value: "ai", label: "AI üretimi" }, { value: "edited", label: "Elle düzenlenmiş" }]} /></Field>
        <Field label="Platform (ürün)"><Sel value={d.platform} onChange={(v) => f.set("platform", v)} options={[{ value: "amazon", label: "Amazon" }, { value: "etsy", label: "Etsy" }, { value: "ebay", label: "eBay" }]} /></Field>
      </div>
      <Field label="Kategori (ürün)" hint="Alt kategoriler dahil; çok ürünlü içerikte herhangi bir ürünü eşleşirse."><CategorySelect facets={facets} value={d.categoryId} onChange={(v) => f.set("categoryId", v)} /></Field>
      <Field label="Marka (ürün)"><BrandSelect facets={facets} value={d.brandId} onChange={(v) => f.set("brandId", v)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Sitede" hint="İnceleme: ürün o dildeki sitede yayında. Yazı: WordPress yazısı (taslak dahil)."><Sel value={d.onSite} onChange={(v) => f.set("onSite", v)} options={[{ value: "yes", label: "Yayında" }, { value: "no", label: "Yayında değil" }]} /></Field>
        <Field label="Site"><Sel value={d.channelId} onChange={(v) => f.set("channelId", v)} options={facets.sites.map((s) => ({ value: s.id, label: s.name }))} all="Tüm siteler" /></Field>
      </div>
      <Field label="Güncellenme tarihi"><DateRange from={d.dateFrom} to={d.dateTo} onFrom={(v) => f.set("dateFrom", v)} onTo={(v) => f.set("dateTo", v)} /></Field>
    </div>
  );

  return (
    <>
      {batch.banner}
      <SelectionBar count={selIds.length} onClear={() => { setSelIds([]); f.reload(); }}>
        <Button size="sm" variant="outline" disabled={batch.busy} onClick={bulkRegenerate}><RefreshCw className="size-4" /> Yeniden üret ({selIds.length})</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={batch.busy} onClick={bulkDelete}><Trash2 className="size-4" /> Sil ({selIds.length})</Button>
      </SelectionBar>
      <DataGrid<AffiliateContentGridRow>
        columns={columns}
        fetcher={async (q: DataGridQuery) => {
          const r = await fetchAffiliateContentsPage(q, eff);
          setRowsById((m) => ({ ...m, ...Object.fromEntries(r.rows.map((x) => [x.id, x])) }));
          return r;
        }}
        getRowId={(r) => r.id}
        enableSelection
        onSelectionChange={setSelIds}
        onSelectAllMatching={(search) => fetchAffiliateContentIds(eff, search)}
        reloadKey={f.reloadKey}
        defaultSort={[{ id: "updated", desc: true }]}
        defaultColumnVisibility={{ model: false, created: false }}
        searchPlaceholder="İçerik başlığı ya da ürün adı ara…"
        filtersSlot={filtersSlot}
        onApplyFilters={() => f.apply()}
        onClearFilters={f.clear}
        activeFilterCount={f.activeCount}
        toolbarLeft={<Button size="sm" asChild><Link href="/affiliate/contents/new"><Sparkles className="size-4" /> Yeni Üret</Link></Button>}
        toolbarExtra={({ resetPage }) => (
          <>
            {[{ v: "", l: "Tümü" }, { v: "multi", l: "Blog yazıları" }, { v: "single", l: "Ürün sayfası / YouTube" }].map((o) => {
              const active = o.v === "" ? !f.applied.kind && !f.applied.scope : f.applied.scope === o.v && !f.applied.kind;
              return (
                <Button key={o.v} size="sm" variant={active ? "default" : "outline"}
                  onClick={() => { const nd = { ...f.applied, kind: "", scope: o.v }; f.setDraft(nd); f.apply(nd); resetPage(); }}>{o.l}</Button>
              );
            })}
          </>
        )}
      />
    </>
  );
}
