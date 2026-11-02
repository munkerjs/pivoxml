"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedProductRow, FeedProductFilters, FeedProductFacets, FeedProductTabCounts, ProductView } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChannelSyncFeed } from "../../products/ChannelSyncFeed";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { fmtPrice, fmtVat, currencySymbol, timeAgo } from "@/lib/feeds/format";
import { fetchProductsPage } from "./actions";
import { fetchPoolCategoryCounts } from "../../products/actions";
import { CategoryFilterField } from "@/components/Common/CategoryTreePicker";
import { bulkConvertToMsc } from "../../products/mscActions";
import { ProductQuickView } from "./ProductQuickView";

interface Draft {
  name: string; brand: string; category: string; categoryPath: string; noImages: boolean; sku: string; gtin: string; mpn: string;
  priceMin: string; priceMax: string; vat: string; stockMin: string; stockMax: string;
  currency: string; minOrder: string; stockUnit: string; status: string; msc: string;
}
const EMPTY: Draft = { name: "", brand: "", category: "", categoryPath: "", noImages: false, sku: "", gtin: "", mpn: "", priceMin: "", priceMax: "", vat: "", stockMin: "", stockMax: "", currency: "", minOrder: "", stockUnit: "", status: "", msc: "" };

function toFilters(d: Draft): FeedProductFilters {
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
  const str = (s: string) => (s.trim() === "" ? undefined : s.trim());
  return {
    name: str(d.name), brand: str(d.brand), category: str(d.category), categoryPath: str(d.categoryPath), noImages: d.noImages || undefined, sku: str(d.sku), gtin: str(d.gtin), mpn: str(d.mpn),
    priceMin: num(d.priceMin), priceMax: num(d.priceMax), vat: str(d.vat), stockMin: num(d.stockMin), stockMax: num(d.stockMax),
    currency: str(d.currency), minOrder: num(d.minOrder), stockUnit: str(d.stockUnit), status: (d.status as "active" | "passive") || undefined,
    msc: (d.msc as "converted" | "not") || undefined,
  };
}

export function ProductsGrid({ feedId, initialData, facets, counts, newProductDays }: {
  feedId: string; initialData?: { rows: FeedProductRow[]; total: number }; facets: FeedProductFacets;
  counts: FeedProductTabCounts; newProductDays: number;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<FeedProductFilters>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [quickId, setQuickId] = useState<string | null>(null);
  // "sync" ürün görünümü değil, bu feed'in kanal gönderim akışı (Güncelleme Sırası) → ayrı tutulur.
  const [view, setView] = useState<ProductView | "sync">("all");
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "" && v !== false).length;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const applyDraft = (d: Draft) => { setDraft(d); setFilters(toFilters(d)); setReloadKey((k) => k + 1); };
  const apply = () => applyDraft(draft);
  const clear = () => { setDraft(EMPTY); setFilters({}); setReloadKey((k) => k + 1); };
  const changeView = (v: string) => { setView(v as ProductView | "sync"); setReloadKey((k) => k + 1); };

  const columns = useMemo<ColumnDef<FeedProductRow, unknown>[]>(() => [
    {
      id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
        const img = row.original.images?.[0];
        return (
          <button type="button" onClick={() => setQuickId(row.original.id)} title="Hızlı önizleme">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {img ? <img src={img} alt="" className="size-10 cursor-pointer rounded object-cover transition hover:opacity-80" /> : <div className="size-10 rounded bg-muted" />}
          </button>
        );
      },
    },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/feeds/${feedId}/products/${row.original.id}`} title={row.original.name ?? undefined} className="block max-w-[240px] truncate font-medium text-foreground hover:underline">{row.original.name ?? row.original.matchValue}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "price", header: "Ham Fiyat", cell: ({ row }) => fmtPrice(row.original.price, row.original.currency) },
    { accessorKey: "vat", header: "KDV", cell: ({ row }) => fmtVat(row.original.vat) },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { accessorKey: "stockUnit", header: "Stok Birimi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "minOrder", header: "Min Sip.", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", cell: ({ row }) => row.original.removedAt ? <Badge variant="destructive">Kaldırıldı</Badge> : row.original.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
    { id: "msc", header: "İşlem", enableSorting: false, cell: ({ row }) => row.original.mscId ? <Badge>İşlemde</Badge> : <span className="text-muted-foreground">—</span> },
    { accessorKey: "updatedAt", header: "Son Güncelleme", cell: ({ row }) => <span className="text-muted-foreground">{timeAgo(row.original.updatedAt)}</span> },
    { accessorKey: "createdAt", header: "Eklenme", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground" title={new Date(row.original.createdAt).toLocaleString("tr-TR")}>{timeAgo(row.original.createdAt)}</span> },
    { accessorKey: "removedAt", header: "Kaldırılma", cell: ({ row }) => row.original.removedAt ? <span className="whitespace-nowrap text-destructive" title={new Date(row.original.removedAt).toLocaleString("tr-TR")}>{timeAgo(row.original.removedAt)}</span> : <span className="text-muted-foreground">—</span> },
    ...(([1, 2, 3, 4, 5] as const).map((n) => ({
      accessorKey: `discount${n}`, header: `İskonto ${n}`,
      cell: ({ getValue }) => { const v = getValue() as string | null; return v != null && v !== "" ? `%${parseFloat(v)}` : "—"; },
    })) as ColumnDef<FeedProductRow, unknown>[]),
  ], [feedId]);

  const hiddenDiscounts = { discount1: false, discount2: false, discount3: false, discount4: false, discount5: false };

  const opts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));
  // Fiyat/stok slider sınırları + mevcut seçim (boş = sınır) — Bekleme Havuzu ile aynı desen.
  const pb = facets.priceBounds ?? { min: 0, max: 0 };
  const pLo = draft.priceMin.trim() === "" ? pb.min : Number(draft.priceMin);
  const pHi = draft.priceMax.trim() === "" ? pb.max : Number(draft.priceMax);
  const onPriceSlide = ([lo, hi]: [number, number]) => setDraft((d) => ({
    ...d, priceMin: lo <= pb.min ? "" : String(lo), priceMax: hi >= pb.max ? "" : String(hi),
  }));
  const sb = facets.stockBounds ?? { min: 0, max: 0 };
  const sLo = draft.stockMin.trim() === "" ? sb.min : Number(draft.stockMin);
  const sHi = draft.stockMax.trim() === "" ? sb.max : Number(draft.stockMax);
  const onStockSlide = ([lo, hi]: [number, number]) => setDraft((d) => ({
    ...d, stockMin: lo <= sb.min ? "" : String(lo), stockMax: hi >= sb.max ? "" : String(hi),
  }));

  const filtersSlot = (
        <div className="space-y-3">
          <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Marka"><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={opts(facets.brands)} /></Field>
          <Field label="Kategori">
            <CategoryFilterField text={draft.category} onText={(v) => set("category", v)} placeholder="kategori içinde ara (ör. Mutfak)"
              path={draft.categoryPath} onPath={(p) => applyDraft({ ...draft, categoryPath: p ?? "", category: p ? "" : draft.category })}
              load={() => fetchPoolCategoryCounts({ ...filters, feedId }, view === "sync" ? "all" : view)} />
          </Field>
          <Field label="Resimsiz Ürünler">
            <SearchSelect value={draft.noImages ? "1" : ""} onChange={(v) => set("noImages", v === "1")} options={[{ value: "1", label: "Sadece resimsiz" }]} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Stok Kodu"><Input value={draft.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
            <Field label="Barkod (GTIN)"><Input value={draft.gtin} onChange={(e) => set("gtin", e.target.value)} /></Field>
          </div>
          <Field label="MPN"><Input value={draft.mpn} onChange={(e) => set("mpn", e.target.value)} /></Field>
          <Field label="Fiyat Aralığı">
            <div className="space-y-2">
              {pb.max > pb.min && (
                <>
                  <RangeSlider min={pb.min} max={pb.max} value={[Math.max(pb.min, Math.min(pLo, pb.max)), Math.max(pb.min, Math.min(pHi, pb.max))]} onChange={onPriceSlide} scale="log" />
                  <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums"><span>{pLo.toLocaleString("tr-TR")}</span><span>{pHi.toLocaleString("tr-TR")}</span></div>
                </>
              )}
              <div className="flex items-center gap-2">
                <Input type="number" placeholder="min" value={draft.priceMin} onChange={(e) => set("priceMin", e.target.value)} />
                <span className="text-muted-foreground">–</span>
                <Input type="number" placeholder="max" value={draft.priceMax} onChange={(e) => set("priceMax", e.target.value)} />
              </div>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="KDV Oranı"><SearchSelect value={draft.vat} onChange={(v) => set("vat", v)} options={facets.vats.map((v) => ({ value: v, label: `%${parseFloat(v)}` }))} /></Field>
            <Field label="Para Birimi"><SearchSelect value={draft.currency} onChange={(v) => set("currency", v)} options={facets.currencies.map((c) => ({ value: c, label: `${currencySymbol(c)} ${c}` }))} /></Field>
          </div>
          <Field label="Stok Sayısı">
            <div className="space-y-2">
              {sb.max > sb.min && (
                <>
                  <RangeSlider min={sb.min} max={sb.max} value={[Math.max(sb.min, Math.min(sLo, sb.max)), Math.max(sb.min, Math.min(sHi, sb.max))]} onChange={onStockSlide} scale="log" />
                  <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums"><span>{sLo.toLocaleString("tr-TR")}</span><span>{sHi.toLocaleString("tr-TR")}</span></div>
                </>
              )}
              <div className="flex items-center gap-2">
                <Input type="number" placeholder="min" value={draft.stockMin} onChange={(e) => set("stockMin", e.target.value)} />
                <span className="text-muted-foreground">–</span>
                <Input type="number" placeholder="max" value={draft.stockMax} onChange={(e) => set("stockMax", e.target.value)} />
              </div>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Stok Birimi"><SearchSelect value={draft.stockUnit} onChange={(v) => set("stockUnit", v)} options={opts(facets.stockUnits)} /></Field>
            <Field label="Min. Sipariş"><SearchSelect value={draft.minOrder} onChange={(v) => set("minOrder", v)} options={facets.minOrders.map((m) => ({ value: String(m), label: String(m) }))} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Durum">
              <SearchSelect value={draft.status} onChange={(v) => set("status", v)} options={[{ value: "active", label: "Aktif" }, { value: "passive", label: "Pasif" }]} />
            </Field>
            <Field label="İşlem Durumu">
              <SearchSelect value={draft.msc} onChange={(v) => set("msc", v)} options={[{ value: "converted", label: "İşleme alınmış" }, { value: "not", label: "Alınmamış" }]} />
            </Field>
          </div>
        </div>
  );

  return (
    <>
      <Tabs value={view} onValueChange={changeView} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">Tüm Ürünler <Badge variant="secondary" className="ml-1.5">{counts.all}</Badge></TabsTrigger>
          <TabsTrigger value="new">Yeni Gelenler <Badge variant="secondary" className="ml-1.5">{counts.new}</Badge></TabsTrigger>
          <TabsTrigger value="removed">Kaldırılanlar <Badge variant="secondary" className="ml-1.5">{counts.removed}</Badge></TabsTrigger>
          <TabsTrigger value="sync">Güncelleme Sırası</TabsTrigger>
        </TabsList>
      </Tabs>
      {view === "sync" && <ChannelSyncFeed feedId={feedId} />}
      {view !== "sync" && view === "new" && (
        <p className="mb-3 rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
          Son <strong>{newProductDays > 0 ? newProductDays : 7}</strong> günde feed&apos;e ilk kez giren ürünler{newProductDays > 0 ? "" : " (varsayılan; Feed düzenle → \"Yeni Ürün Gün Sayısı\" ile değiştirebilirsiniz)"}. En yeni üstte.
        </p>
      )}
      {view === "all" && counts.removed > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Kaldırılan <strong>{counts.removed}</strong> ürün bu listede gösterilmiyor. Feed&apos;in son senkronunda XML&apos;de bulunmayan ürünler kaldırıldı sayılır.{" "}
            <button type="button" onClick={() => changeView("removed")} className="font-medium underline underline-offset-2">Kaldırılanlar</button> sekmesinden görebilirsiniz.
          </span>
        </div>
      )}
      {view !== "sync" && (
      <DataGrid<FeedProductRow>
        columns={columns}
        key={view}
        fetcher={(q: DataGridQuery) => fetchProductsPage(feedId, q, filters, view, newProductDays)}
        getRowId={(p) => p.id}
        hideSearch
        enableColumnToggle
        defaultColumnVisibility={{ ...hiddenDiscounts, removedAt: view === "removed", createdAt: view !== "removed" }}
        enableSelection
        bulkActions={[{
          label: "Toplu İşleme Al",
          confirm: "Seçili ürünler işleme alınsın mı? (Zaten işlemde olanlar atlanır)",
          run: async (ids) => { const r = await bulkConvertToMsc(ids); if (r.error && !r.created) { toast.error(r.error); return; } toast.success(`${r.created} MSC oluşturuldu${r.skipped ? ` · ${r.skipped} atlandı` : ""}`); if (r.notice) toast.warning(r.notice, { duration: 10000 }); },
        }]}
        filtersSlot={filtersSlot}
        onApplyFilters={apply}
        onClearFilters={clear}
        activeFilterCount={activeCount}
        reloadKey={reloadKey}
        initialData={reloadKey === 0 && view === "all" ? initialData : undefined}
      />
      )}
      <Modal open={!!quickId} onClose={() => setQuickId(null)} title="Ürün Önizleme" className="max-w-3xl">
        {quickId && <ProductQuickView feedId={feedId} productId={quickId} />}
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
