"use client";
import React, { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedProductRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchProductsPage } from "./actions";

export function ProductsGrid({ feedId, initialData }: { feedId: string; initialData?: { rows: FeedProductRow[]; total: number } }) {
  const columns = useMemo<ColumnDef<FeedProductRow, unknown>[]>(() => [
    {
      id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
        const img = row.original.images?.[0];
        // eslint-disable-next-line @next/next/no-img-element
        return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />;
      },
    },
    { accessorKey: "brand", header: "Marka", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "sku", header: "Stok Kodu", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "price", header: "Ham Fiyat", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "vat", header: "KDV", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "stock", header: "Stok", enableSorting: false, cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "currency", header: "Birim", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "minOrder", header: "Min Sip.", enableSorting: false, cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], []);

  return (
    <DataGrid<FeedProductRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchProductsPage(feedId, q)}
      getRowId={(p) => p.id}
      searchPlaceholder="Ürün ara…"
      enableColumnToggle
      enableSortMenu
      initialData={initialData}
    />
  );
}
