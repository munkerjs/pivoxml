"use client";
// Ürün Analizleri tablosu: sade liste (ürün + tarih); satıra tıklayınca analiz iç sayfası açılır.
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import type { AnalysisListRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { fetchAnalysesPage } from "./actions";

const dt = (v: string) => new Date(v).toLocaleString("tr-TR");

export function AnalysesGrid() {
  const router = useRouter();

  const columns = React.useMemo<ColumnDef<AnalysisListRow, unknown>[]>(() => [
    {
      accessorKey: "productName", header: "Ürün", enableSorting: true,
      cell: ({ row }) => (
        <Link href={`/analyses/${row.original.id}`} className="block min-w-0 truncate font-medium text-foreground hover:underline">
          {row.original.productName || "—"}
        </Link>
      ),
    },
    { accessorKey: "createdAt", header: "Tarih", cell: ({ getValue }) => <span className="text-muted-foreground">{dt(getValue() as string)}</span> },
  ], []);

  const rowActions = (r: AnalysisListRow): RowAction[] => {
    const acts: RowAction[] = [{ label: "Analizi Gör", onClick: () => router.push(`/analyses/${r.id}`) }];
    if (r.mscId) acts.push({ label: "Ürüne Git", onClick: () => router.push(`/msc/${r.mscId}`) });
    return acts;
  };

  return (
    <DataGrid<AnalysisListRow>
      columns={columns}
      fetcher={fetchAnalysesPage}
      getRowId={(r) => r.id}
      enableSortMenu
      defaultSort={[{ id: "createdAt", desc: true }]}
      rowActions={rowActions}
      searchPlaceholder="Ürün adı / kategori ara…"
    />
  );
}
