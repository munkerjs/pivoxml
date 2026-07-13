"use client";
import React, { useMemo } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow, MscFilters, SuspiciousMscCounts } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { fetchSuspiciousPage } from "./actions";

const TABS: { key: string; label: string; filter: MscFilters; hint: string; countKey: keyof SuspiciousMscCounts }[] = [
  { key: "novat", label: "KDV Eksik", filter: { noVat: true }, countKey: "noVat", hint: "KDV oranı boş ya da %0 — vergi/fiyat hesabı yanlış olabilir." },
  { key: "noimg", label: "Görselsiz", filter: { noImages: true }, countKey: "noImages", hint: "Hiç görseli olmayan ürünler; sitede/pazaryerinde kötü görünür." },
  { key: "nocat", label: "Kategorisiz", filter: { noCategory: true }, countKey: "noCategory", hint: "Kategori bilgisi girilmemiş ürünler." },
  { key: "nobarcode", label: "Barkodsuz", filter: { noBarcode: true }, countKey: "noBarcode", hint: "Barkod (GTIN) girilmemiş ürünler; eşleştirme ve pazaryeri için gerekir." },
];

const fmtVat = (v: string | null) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) && n > 0 ? `%${n}` : "—"; };

export function SuspiciousReport({ counts }: { counts: SuspiciousMscCounts }) {
  const columns = useMemo<ColumnDef<MscRow, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
      const img = row.original.images?.[0];
      return (
        <Link href={`/msc/${row.original.id}`} target="_blank" rel="noopener noreferrer" title="Ürünü yeni sekmede aç">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img ? <img src={img} alt="" className="size-10 rounded object-cover transition hover:opacity-80" /> : <div className="grid size-10 place-items-center rounded bg-muted text-[9px] text-muted-foreground">yok</div>}
        </Link>
      );
    } },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/msc/${row.original.id}`} target="_blank" rel="noopener noreferrer" title={row.original.name} className="block max-w-[280px] truncate font-medium text-primary hover:underline">{row.original.name || "—"}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "barcode", header: "Barkod", enableSorting: false, cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || <span className="text-destructive">—</span>}</span> },
    { id: "vat", header: "KDV", enableSorting: false, cell: ({ row }) => { const v = fmtVat(row.original.vatRate); return v === "—" ? <span className="text-destructive">—</span> : v; } },
    { accessorKey: "category", header: "Kategori", enableSorting: false, cell: ({ getValue }) => { const v = (getValue() as string) || ""; return v ? <span title={v} className="block max-w-[200px] truncate">{v}</span> : <span className="text-destructive">—</span>; } },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { id: "published", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.published ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Taslak</Badge> },
  ], []);

  return (
    <Tabs defaultValue="novat">
      <TabsList className="flex flex-wrap">
        {TABS.map((t) => (
          <TabsTrigger key={t.key} value={t.key}>
            {t.label}
            <Badge variant={counts[t.countKey] > 0 ? "destructive" : "secondary"} className="ml-1.5">{counts[t.countKey].toLocaleString("tr-TR")}</Badge>
          </TabsTrigger>
        ))}
      </TabsList>
      {TABS.map((t) => (
        <TabsContent key={t.key} value={t.key} className="pt-4">
          <p className="mb-3 text-sm text-muted-foreground">{t.hint} Ürün adına tıklayınca kart yeni sekmede açılır.</p>
          <DataGrid<MscRow>
            columns={columns}
            fetcher={(q: DataGridQuery) => fetchSuspiciousPage(q, t.filter)}
            getRowId={(r) => r.id}
            searchPlaceholder="Ürün ara…"
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}
