"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import type { SupplierRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { fetchSuppliersPage, deleteSuppliers } from "./actions";

export function SuppliersGrid() {
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);

  const columns = useMemo<ColumnDef<SupplierRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Tedarikçi Adı", cell: ({ row }) => <Link href={`/suppliers/${row.original.id}`} className="font-medium text-foreground hover:underline">{row.original.name}</Link> },
    { accessorKey: "priority", header: "Öncelik" },
    { accessorKey: "avgDeliveryDays", header: "Ort. Teslim", cell: ({ getValue }) => (getValue() == null ? "—" : `${getValue()} gün`) },
    { accessorKey: "status", header: "Durum", cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
    { accessorKey: "createdAt", header: "Oluşturulma", cell: ({ getValue }) => new Date(getValue() as string).toLocaleDateString("tr-TR") },
  ], []);

  const rowActions = (s: SupplierRow): RowAction[] => [
    { label: "Düzenle", onClick: () => router.push(`/suppliers/${s.id}`) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${s.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deleteSuppliers([s.id]); toast.success("Silindi"); setReloadKey((k) => k + 1); }
      catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <DataGrid<SupplierRow>
      columns={columns}
      fetcher={fetchSuppliersPage}
      getRowId={(s) => s.id}
      enableSelection
      enableColumnToggle
      enableSortMenu
      defaultSort={[{ id: "name", desc: false }]}
      rowActions={rowActions}
      reloadKey={reloadKey}
      searchPlaceholder="Tedarikçi ara…"
      bulkActions={[{ label: "Seçilenleri sil", run: deleteSuppliers, confirm: "Seçili tedarikçiler silinsin mi?" }]}
    />
  );
}
