"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedProductRow, FeedProductFilters, FeedProductFacets } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { fmtPrice, fmtVat, currencySymbol, timeAgo } from "@/lib/feeds/format";
import { fetchProductsPage } from "./actions";
import { ProductQuickView } from "./ProductQuickView";

interface Draft {
  name: string; brand: string; noImages: boolean; sku: string; gtin: string; mpn: string;
  priceMin: string; priceMax: string; vat: string; stockMin: string; stockMax: string;
  currency: string; minOrder: string; stockUnit: string; status: string;
}
const EMPTY: Draft = { name: "", brand: "", noImages: false, sku: "", gtin: "", mpn: "", priceMin: "", priceMax: "", vat: "", stockMin: "", stockMax: "", currency: "", minOrder: "", stockUnit: "", status: "" };

function toFilters(d: Draft): FeedProductFilters {
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
  const str = (s: string) => (s.trim() === "" ? undefined : s.trim());
  return {
    name: str(d.name), brand: str(d.brand), noImages: d.noImages || undefined, sku: str(d.sku), gtin: str(d.gtin), mpn: str(d.mpn),
    priceMin: num(d.priceMin), priceMax: num(d.priceMax), vat: str(d.vat), stockMin: num(d.stockMin), stockMax: num(d.stockMax),
    currency: str(d.currency), minOrder: num(d.minOrder), stockUnit: str(d.stockUnit), status: (d.status as "active" | "passive") || undefined,
  };
}

export function ProductsGrid({ feedId, initialData, facets }: {
  feedId: string; initialData?: { rows: FeedProductRow[]; total: number }; facets: FeedProductFacets;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<FeedProductFilters>({});
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [quickId, setQuickId] = useState<string | null>(null);
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "" && v !== false).length;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = () => { setFilters(toFilters(draft)); setReloadKey((k) => k + 1); setOpen(false); };
  const clear = () => { setDraft(EMPTY); setFilters({}); setReloadKey((k) => k + 1); setOpen(false); };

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
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "stockUnit", header: "Stok Birimi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "minOrder", header: "Min Sip.", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
    { accessorKey: "updatedAt", header: "Son Güncelleme", cell: ({ row }) => <span className="text-muted-foreground">{timeAgo(row.original.updatedAt)}</span> },
  ], [feedId]);

  const filterBtn = (
    <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
      <SlidersHorizontal className="size-4" /> Filtreler{activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
    </Button>
  );

  const opts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));

  return (
    <>
      <DataGrid<FeedProductRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchProductsPage(feedId, q, filters)}
        getRowId={(p) => p.id}
        hideSearch
        toolbarLeft={filterBtn}
        enableColumnToggle
        reloadKey={reloadKey}
        initialData={reloadKey === 0 ? initialData : undefined}
      />
      <Offcanvas open={open} onClose={() => setOpen(false)} title="Filtreler"
        footer={<div className="flex justify-between gap-2"><Button variant="outline" size="sm" onClick={clear}>Temizle</Button><Button size="sm" onClick={apply}>Uygula</Button></div>}>
        <div className="space-y-3">
          <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Marka"><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={opts(facets.brands)} /></Field>
          <Field label="Resimsiz Ürünler">
            <SearchSelect value={draft.noImages ? "1" : ""} onChange={(v) => set("noImages", v === "1")} options={[{ value: "1", label: "Sadece resimsiz" }]} />
          </Field>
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
          <Field label="Durum">
            <SearchSelect value={draft.status} onChange={(v) => set("status", v)} options={[{ value: "active", label: "Aktif" }, { value: "passive", label: "Pasif" }]} />
          </Field>
        </div>
      </Offcanvas>
      <Modal open={!!quickId} onClose={() => setQuickId(null)} title="Ürün Önizleme" className="max-w-3xl">
        {quickId && <ProductQuickView feedId={feedId} productId={quickId} />}
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
