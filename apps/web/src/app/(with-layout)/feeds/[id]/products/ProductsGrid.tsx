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
import { fetchProductsPage } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

function fmtPrice(price: string | null, currency: string | null): string {
  if (price == null || price === "") return "—";
  const n = parseFloat(price);
  if (isNaN(n)) return "—";
  return `${n.toFixed(2)}${currency ? ` ${currency}` : ""}`;
}
function fmtVat(vat: string | null): string {
  if (vat == null || vat === "") return "—";
  const n = parseFloat(vat);
  return isNaN(n) ? "—" : `%${n}`;
}
function fmtStock(stock: number | null, unit: string | null): string {
  if (stock == null) return "—";
  return `${stock}${unit ? ` ${unit}` : ""}`;
}

interface Draft {
  name: string; brand: string; noImages: boolean; sku: string; gtin: string; mpn: string;
  priceMin: string; priceMax: string; vat: string; stockMin: string; stockMax: string;
  currency: string; minOrder: string; status: string;
}
const EMPTY: Draft = { name: "", brand: "", noImages: false, sku: "", gtin: "", mpn: "", priceMin: "", priceMax: "", vat: "", stockMin: "", stockMax: "", currency: "", minOrder: "", status: "" };

function toFilters(d: Draft): FeedProductFilters {
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
  const str = (s: string) => (s.trim() === "" ? undefined : s.trim());
  return {
    name: str(d.name), brand: str(d.brand), noImages: d.noImages || undefined, sku: str(d.sku), gtin: str(d.gtin), mpn: str(d.mpn),
    priceMin: num(d.priceMin), priceMax: num(d.priceMax), vat: str(d.vat), stockMin: num(d.stockMin), stockMax: num(d.stockMax),
    currency: str(d.currency), minOrder: num(d.minOrder), status: (d.status as "active" | "passive") || undefined,
  };
}

export function ProductsGrid({ feedId, initialData, facets }: {
  feedId: string; initialData?: { rows: FeedProductRow[]; total: number }; facets: FeedProductFacets;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<FeedProductFilters>({});
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "" && v !== false).length;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = () => { setFilters(toFilters(draft)); setReloadKey((k) => k + 1); setOpen(false); };
  const clear = () => { setDraft(EMPTY); setFilters({}); setReloadKey((k) => k + 1); setOpen(false); };

  const columns = useMemo<ColumnDef<FeedProductRow, unknown>[]>(() => [
    {
      id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
        const img = row.original.images?.[0];
        return (
          <Link href={`/feeds/${feedId}/products/${row.original.id}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />}
          </Link>
        );
      },
    },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/feeds/${feedId}/products/${row.original.id}`} className="font-medium text-foreground hover:underline">{row.original.name ?? row.original.matchValue}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "price", header: "Ham Fiyat", cell: ({ row }) => fmtPrice(row.original.price, row.original.currency) },
    { accessorKey: "vat", header: "KDV", cell: ({ row }) => fmtVat(row.original.vat) },
    { accessorKey: "stock", header: "Stok", cell: ({ row }) => fmtStock(row.original.stock, row.original.stockUnit) },
    { accessorKey: "minOrder", header: "Min Sip.", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], [feedId]);

  const filterBtn = (
    <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
      <SlidersHorizontal className="size-4" /> Filtreler{activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
    </Button>
  );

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
          <Field label="Marka">
            <select className={sel} value={draft.brand} onChange={(e) => set("brand", e.target.value)}>
              <option value="">Hepsi</option>
              {facets.brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Resimsiz Ürünler">
            <select className={sel} value={draft.noImages ? "1" : ""} onChange={(e) => set("noImages", e.target.value === "1")}>
              <option value="">Hepsi</option>
              <option value="1">Sadece resimsiz</option>
            </select>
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
            <Field label="KDV Oranı">
              <select className={sel} value={draft.vat} onChange={(e) => set("vat", e.target.value)}>
                <option value="">Hepsi</option>
                {facets.vats.map((v) => <option key={v} value={v}>%{parseFloat(v)}</option>)}
              </select>
            </Field>
            <Field label="Para Birimi">
              <select className={sel} value={draft.currency} onChange={(e) => set("currency", e.target.value)}>
                <option value="">Hepsi</option>
                {facets.currencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Stok Sayısı">
            <div className="flex items-center gap-2">
              <Input type="number" placeholder="min" value={draft.stockMin} onChange={(e) => set("stockMin", e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="number" placeholder="max" value={draft.stockMax} onChange={(e) => set("stockMax", e.target.value)} />
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Min. Sipariş">
              <select className={sel} value={draft.minOrder} onChange={(e) => set("minOrder", e.target.value)}>
                <option value="">Hepsi</option>
                {facets.minOrders.map((m) => <option key={m} value={String(m)}>{m}</option>)}
              </select>
            </Field>
            <Field label="Durum">
              <select className={sel} value={draft.status} onChange={(e) => set("status", e.target.value)}>
                <option value="">Hepsi</option>
                <option value="active">Aktif</option>
                <option value="passive">Pasif</option>
              </select>
            </Field>
          </div>
        </div>
      </Offcanvas>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
