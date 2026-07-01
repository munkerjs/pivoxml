"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { Info } from "lucide-react";
import type { PoolProductRow, PoolProductFilters, PoolFacets, FeedProductTabCounts, ProductView } from "@velocity/db";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { fmtPrice, fmtVat, currencySymbol, timeAgo } from "@/lib/feeds/format";
import { fetchPoolProductsPage } from "./actions";
import { bulkConvertToMsc } from "./mscActions";
import { MscModal } from "./MscModal";

interface Draft {
  name: string; supplierId: string; feedId: string; sourceType: string; brand: string; noImages: boolean;
  sku: string; gtin: string; mpn: string; priceMin: string; priceMax: string; vat: string;
  stockMin: string; stockMax: string; currency: string; minOrder: string; stockUnit: string; status: string; msc: string;
}
const EMPTY: Draft = {
  name: "", supplierId: "", feedId: "", sourceType: "", brand: "", noImages: false, sku: "", gtin: "", mpn: "",
  priceMin: "", priceMax: "", vat: "", stockMin: "", stockMax: "", currency: "", minOrder: "", stockUnit: "", status: "", msc: "",
};

function toFilters(d: Draft): PoolProductFilters {
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
  const str = (s: string) => (s.trim() === "" ? undefined : s.trim());
  return {
    name: str(d.name), supplierId: str(d.supplierId), feedId: str(d.feedId),
    sourceType: (d.sourceType as "xml" | "scraper") || undefined,
    brand: str(d.brand), noImages: d.noImages || undefined, sku: str(d.sku), gtin: str(d.gtin), mpn: str(d.mpn),
    priceMin: num(d.priceMin), priceMax: num(d.priceMax), vat: str(d.vat), stockMin: num(d.stockMin), stockMax: num(d.stockMax),
    currency: str(d.currency), minOrder: num(d.minOrder), stockUnit: str(d.stockUnit), status: (d.status as "active" | "passive") || undefined,
    msc: (d.msc as "converted" | "not") || undefined,
  };
}

const fmtTry = (v: string | null) => (v ? `₺ ${parseFloat(v).toFixed(2)}` : "—");

export function PoolProductsGrid({ initialData, facets, counts }: {
  initialData?: { rows: PoolProductRow[]; total: number }; facets: PoolFacets; counts: FeedProductTabCounts;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<PoolProductFilters>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [view, setView] = useState<ProductView>("all");
  const [mscRow, setMscRow] = useState<PoolProductRow | null>(null);
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "" && v !== false).length;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = () => { setFilters(toFilters(draft)); setReloadKey((k) => k + 1); };
  const clear = () => { setDraft(EMPTY); setFilters({}); setReloadKey((k) => k + 1); };
  const changeView = (v: string) => { setView(v as ProductView); setReloadKey((k) => k + 1); };

  const columns = useMemo<ColumnDef<PoolProductRow, unknown>[]>(() => [
    {
      id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
        const img = row.original.images?.[0];
        return (
          <Link href={`/feeds/${row.original.feedId}/products/${row.original.id}?from=pool`} title="Ürün detayı">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {img ? <img src={img} alt="" className="size-10 rounded object-cover transition hover:opacity-80" /> : <div className="size-10 rounded bg-muted" />}
          </Link>
        );
      },
    },
    { accessorKey: "supplierName", header: "Tedarikçi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "feedName", header: "Feed", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/feeds/${row.original.feedId}/products/${row.original.id}?from=pool`} title={row.original.name ?? undefined} className="block max-w-[220px] truncate font-medium text-foreground hover:underline">{row.original.name ?? row.original.matchValue}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "price", header: "Ham Fiyat", cell: ({ row }) => fmtPrice(row.original.price, row.original.currency) },
    { accessorKey: "priceConverted", header: "Dönüştürülmüş (₺)", cell: ({ row }) => fmtTry(row.original.priceConverted) },
    { accessorKey: "vat", header: "KDV", cell: ({ row }) => fmtVat(row.original.vat) },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { accessorKey: "stockUnit", header: "Stok Birimi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "minOrder", header: "Min Sip.", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", cell: ({ row }) => row.original.removedAt ? <Badge variant="destructive">Kaldırıldı</Badge> : row.original.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
    { id: "msc", header: "MSC", enableSorting: false, cell: ({ row }) => row.original.mscId ? <Badge>MSC</Badge> : <span className="text-muted-foreground">—</span> },
    { accessorKey: "updatedAt", header: "Son Güncelleme", cell: ({ row }) => <span className="text-muted-foreground">{timeAgo(row.original.updatedAt)}</span> },
    ...(([1, 2, 3, 4, 5] as const).map((n) => ({
      accessorKey: `discount${n}`, header: `İskonto ${n}`,
      cell: ({ getValue }) => { const v = getValue() as string | null; return v != null && v !== "" ? `%${parseFloat(v)}` : "—"; },
    })) as ColumnDef<PoolProductRow, unknown>[]),
  ], []);

  const hiddenDiscounts = { discount1: false, discount2: false, discount3: false, discount4: false, discount5: false };

  const rowActions = (row: PoolProductRow): RowAction[] => [
    { label: "Master Stok Kartına Çevir", onClick: () => setMscRow(row) },
  ];

  const opts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));

  const filtersSlot = (
    <div className="space-y-3">
      <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tedarikçi"><SearchSelect value={draft.supplierId} onChange={(v) => set("supplierId", v)} options={facets.suppliers.map((s) => ({ value: s.id, label: s.name }))} /></Field>
        <Field label="Feed"><SearchSelect value={draft.feedId} onChange={(v) => set("feedId", v)} options={facets.feeds.map((f) => ({ value: f.id, label: f.name }))} /></Field>
      </div>
      <Field label="Kaynak Tipi"><SearchSelect value={draft.sourceType} onChange={(v) => set("sourceType", v)} options={[{ value: "xml", label: "XML" }, { value: "scraper", label: "Scraper" }]} /></Field>
      <Field label="Marka"><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={opts(facets.brands)} /></Field>
      <Field label="Resimsiz Ürünler"><SearchSelect value={draft.noImages ? "1" : ""} onChange={(v) => set("noImages", v === "1")} options={[{ value: "1", label: "Sadece resimsiz" }]} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stok Kodu"><Input value={draft.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
        <Field label="Barkod (GTIN)"><Input value={draft.gtin} onChange={(e) => set("gtin", e.target.value)} /></Field>
      </div>
      <Field label="MPN"><Input value={draft.mpn} onChange={(e) => set("mpn", e.target.value)} /></Field>
      <Field label="Fiyat Aralığı">
        <div className="flex items-center gap-2">
          <Input type="number" placeholder="min" value={draft.priceMin} onChange={(e) => set("priceMin", e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input type="number" placeholder="max" value={draft.priceMax} onChange={(e) => set("priceMax", e.target.value)} />
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="KDV Oranı"><SearchSelect value={draft.vat} onChange={(v) => set("vat", v)} options={facets.vats.map((v) => ({ value: v, label: `%${parseFloat(v)}` }))} /></Field>
        <Field label="Para Birimi"><SearchSelect value={draft.currency} onChange={(v) => set("currency", v)} options={facets.currencies.map((c) => ({ value: c, label: `${currencySymbol(c)} ${c}` }))} /></Field>
      </div>
      <Field label="Stok Sayısı">
        <div className="flex items-center gap-2">
          <Input type="number" placeholder="min" value={draft.stockMin} onChange={(e) => set("stockMin", e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input type="number" placeholder="max" value={draft.stockMax} onChange={(e) => set("stockMax", e.target.value)} />
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stok Birimi"><SearchSelect value={draft.stockUnit} onChange={(v) => set("stockUnit", v)} options={opts(facets.stockUnits)} /></Field>
        <Field label="Min. Sipariş"><SearchSelect value={draft.minOrder} onChange={(v) => set("minOrder", v)} options={facets.minOrders.map((m) => ({ value: String(m), label: String(m) }))} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Durum"><SearchSelect value={draft.status} onChange={(v) => set("status", v)} options={[{ value: "active", label: "Aktif" }, { value: "passive", label: "Pasif" }]} /></Field>
        <Field label="MSC Durumu"><SearchSelect value={draft.msc} onChange={(v) => set("msc", v)} options={[{ value: "converted", label: "MSC'ye çevrilmiş" }, { value: "not", label: "Çevrilmemiş" }]} /></Field>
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
        </TabsList>
      </Tabs>
      {view === "all" && counts.removed > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>Kaldırılan <strong>{counts.removed}</strong> ürün bu listede gösterilmiyor. <button type="button" onClick={() => changeView("removed")} className="font-medium underline underline-offset-2">Kaldırılanlar</button> sekmesinden görebilirsiniz.</span>
        </div>
      )}
      <DataGrid<PoolProductRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchPoolProductsPage(q, filters, view)}
        getRowId={(p) => p.id}
        hideSearch
        enableColumnToggle
        defaultColumnVisibility={hiddenDiscounts}
        enableSelection
        bulkActions={[{
          label: "Toplu Master Karta Çevir",
          confirm: "Seçili ürünler Master Stok Kartı'na çevrilsin mi? (Zaten çevrilmiş olanlar atlanır)",
          run: async (ids) => { const r = await bulkConvertToMsc(ids); toast.success(`${r.created} MSC oluşturuldu${r.skipped ? ` · ${r.skipped} atlandı` : ""}`); },
        }]}
        rowActions={rowActions}
        filtersSlot={filtersSlot}
        onApplyFilters={apply}
        onClearFilters={clear}
        activeFilterCount={activeCount}
        reloadKey={reloadKey}
        initialData={reloadKey === 0 && view === "all" ? initialData : undefined}
      />
      <Modal open={!!mscRow} onClose={() => setMscRow(null)} title="Master Stok Kartına Çevir" className="max-w-6xl">
        {mscRow && <MscModal product={mscRow} onClose={() => setMscRow(null)} onCreated={() => setReloadKey((k) => k + 1)} />}
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
