"use client";
import React, { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedProductRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchProductsPage } from "./actions";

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

export function ProductsGrid({ feedId, initialData }: { feedId: string; initialData?: { rows: FeedProductRow[]; total: number } }) {
  const columns = useMemo<ColumnDef<FeedProductRow, unknown>[]>(() => [
    {
      id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
        const img = row.original.images?.[0];
        // eslint-disable-next-line @next/next/no-img-element
        return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />;
      },
    },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "price", header: "Ham Fiyat", cell: ({ row }) => fmtPrice(row.original.price, row.original.currency) },
    { accessorKey: "vat", header: "KDV", cell: ({ row }) => fmtVat(row.original.vat) },
    { accessorKey: "stock", header: "Stok", cell: ({ row }) => fmtStock(row.original.stock, row.original.stockUnit) },
    { accessorKey: "minOrder", header: "Min Sip.", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], []);

  return (
    <DataGrid<FeedProductRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchProductsPage(feedId, q)}
      getRowId={(p) => p.id}
      hideSearch
      enableColumnToggle
      initialData={initialData}
    />
  );
}
