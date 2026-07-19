"use client";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import type { PackageRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { fetchPackagesPage, deletePackages } from "./actions";

export function PackagesGrid() {
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);
  const columns = useMemo<ColumnDef<PackageRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ad", cell: ({ row }) => <button onClick={() => router.push(`/admin/packages/${row.original.id}`)} className="font-medium text-primary hover:underline">{row.original.name}</button> },
    { accessorKey: "priceMonthlyUsd", header: "Aylık (USD)", enableSorting: false, cell: ({ getValue }) => `$${getValue()}` },
    { accessorKey: "priceYearlyUsd", header: "Yıllık (USD)", enableSorting: false, cell: ({ getValue }) => `$${getValue()}` },
    { accessorKey: "modules", header: "Modül", enableSorting: false, cell: ({ getValue }) => (getValue() as string[]).length },
    { accessorKey: "isActive", header: "Durum", enableSorting: false, cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        {row.original.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
        {row.original.isHidden && <Badge variant="outline">Gizli</Badge>}
      </span>
    ) },
  ], []);

  const rowActions = (p: PackageRow): RowAction[] => [
    { label: "Düzenle", onClick: () => router.push(`/admin/packages/${p.id}`) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${p.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deletePackages([p.id]); toast.success("Silindi"); setReloadKey((k) => k + 1); }
      catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <DataGrid<PackageRow>
      columns={columns}
      fetcher={fetchPackagesPage}
      getRowId={(p) => p.id}
      rowActions={rowActions}
      reloadKey={reloadKey}
      searchPlaceholder="Paket ara…"
    />
  );
}
