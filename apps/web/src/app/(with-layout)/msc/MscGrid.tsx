"use client";
import React, { useMemo } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fmtPrice, fmtVat } from "@/lib/feeds/format";
import { fetchMscPage } from "./actions";

const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");

export function MscGrid({ initialData }: { initialData?: { rows: MscRow[]; total: number } }) {
  const columns = useMemo<ColumnDef<MscRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/msc/${row.original.id}`} title={row.original.name} className="block max-w-[280px] truncate font-medium text-foreground hover:underline">{row.original.name || "—"}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "brand", header: "Marka", enableSorting: false, cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "category", header: "Kategori", enableSorting: false, cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "listPrice", header: "Liste Fiyatı", cell: ({ row }) => fmtPrice(row.original.listPrice, row.original.costCurrency) },
    { id: "vat", header: "KDV", enableSorting: false, cell: ({ row }) => fmtVat(row.original.vatRate) },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { id: "published", header: "Yayın", enableSorting: false, cell: ({ row }) => row.original.published ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">Taslak</Badge> },
    { accessorKey: "createdAt", header: "Oluşturulma", cell: ({ row }) => <span className="text-muted-foreground">{fmtDate(row.original.createdAt)}</span> },
  ], []);

  return (
    <DataGrid<MscRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchMscPage(q)}
      getRowId={(r) => r.id}
      searchPlaceholder="Ürün adı ile ara…"
      enableColumnToggle
      initialData={initialData}
    />
  );
}
