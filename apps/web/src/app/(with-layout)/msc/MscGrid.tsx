"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow, MscFilters } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { fmtPrice, fmtVat } from "@/lib/feeds/format";
import { fetchMscPage } from "./actions";

const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");

interface Draft { name: string; brand: string; sku: string; category: string; published: string; sold: string }
const EMPTY: Draft = { name: "", brand: "", sku: "", category: "", published: "", sold: "" };
function toFilters(d: Draft): MscFilters {
  const s = (v: string) => (v.trim() === "" ? undefined : v.trim());
  return {
    name: s(d.name), brand: s(d.brand), sku: s(d.sku), category: s(d.category),
    published: (d.published as "yes" | "no") || undefined, sold: (d.sold as "yes" | "no") || undefined,
  };
}

export function MscGrid({ initialData, baseFilter }: { initialData?: { rows: MscRow[]; total: number }; baseFilter?: MscFilters }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<MscFilters>({});
  const [reloadKey, setReloadKey] = useState(0);
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "").length;
  const eff = { ...filters, ...baseFilter }; // baseFilter her zaman geçerli (ör. Satıştaki Ürünler → sold:"yes")
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = () => { setFilters(toFilters(draft)); setReloadKey((k) => k + 1); };
  const clear = () => { setDraft(EMPTY); setFilters({}); setReloadKey((k) => k + 1); };

  const columns = useMemo<ColumnDef<MscRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/msc/${row.original.id}`} title={row.original.name} className="block max-w-[260px] truncate font-medium text-foreground hover:underline">{row.original.name || "—"}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "brand", header: "Marka", enableSorting: false, cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "category", header: "Kategori", enableSorting: false, cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "listPrice", header: "Liste Fiyatı", cell: ({ row }) => fmtPrice(row.original.listPrice, row.original.costCurrency) },
    { id: "vat", header: "KDV", enableSorting: false, cell: ({ row }) => fmtVat(row.original.vatRate) },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { id: "channels", header: "Kanal Sayısı", enableSorting: false, cell: ({ row }) => {
      const n = row.original.publishedCount ?? 0;
      return n > 0 ? <span className="inline-flex items-center gap-1.5"><Badge>Satışta</Badge><span className="text-muted-foreground">{n} site</span></span> : <span className="text-muted-foreground">—</span>;
    } },
    { id: "published", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.published ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Taslak</Badge> },
    { accessorKey: "createdAt", header: "Oluşturulma", cell: ({ row }) => <span className="text-muted-foreground">{fmtDate(row.original.createdAt)}</span> },
  ], []);

  const filtersSlot = (
    <div className="space-y-3">
      <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Marka"><Input value={draft.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
        <Field label="Stok Kodu"><Input value={draft.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
      </div>
      <Field label="Kategori"><Input value={draft.category} onChange={(e) => set("category", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Yayın Durumu"><SearchSelect value={draft.published} onChange={(v) => set("published", v)} options={[{ value: "yes", label: "Yayında" }, { value: "no", label: "Taslak" }]} /></Field>
        {!baseFilter?.sold && <Field label="Satış Durumu"><SearchSelect value={draft.sold} onChange={(v) => set("sold", v)} options={[{ value: "yes", label: "Satışta (≥1 site)" }, { value: "no", label: "Satışta değil" }]} /></Field>}
      </div>
    </div>
  );

  return (
    <DataGrid<MscRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchMscPage(q, eff)}
      getRowId={(r) => r.id}
      hideSearch
      enableColumnToggle
      filtersSlot={filtersSlot}
      onApplyFilters={apply}
      onClearFilters={clear}
      activeFilterCount={activeCount}
      reloadKey={reloadKey}
      initialData={reloadKey === 0 ? initialData : undefined}
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
