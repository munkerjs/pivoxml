"use client";
import React, { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { OrderRow } from "@velocity/db";
import { DataGrid } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchProvisionsPage } from "./actions";

const statusBadge: Record<string, React.ReactNode> = {
  success: <Badge variant="success">Başarılı</Badge>,
  failed: <Badge variant="destructive">Başarısız</Badge>,
  initiated: <Badge variant="secondary">Başlatıldı</Badge>,
  pending: <Badge variant="secondary">Beklemede</Badge>,
  refunded: <Badge variant="outline">İade</Badge>,
};

export function ProvisionsGrid() {
  const columns = useMemo<ColumnDef<OrderRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Tarih", enableSorting: false, cell: ({ getValue }) => new Date(getValue() as string).toLocaleString("tr-TR") },
    { accessorKey: "provider", header: "Sağlayıcı", enableSorting: false },
    { accessorKey: "amountTry", header: "Tutar (TRY)", enableSorting: false, cell: ({ getValue }) => `₺${getValue()}` },
    { accessorKey: "amountUsd", header: "USD", enableSorting: false, cell: ({ getValue }) => `$${getValue()}` },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => statusBadge[getValue() as string] ?? String(getValue()) },
    { accessorKey: "errorCode", header: "Hata", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
  ], []);
  return <DataGrid<OrderRow> columns={columns} fetcher={fetchProvisionsPage} getRowId={(o) => o.id} searchPlaceholder="Ara…" />;
}
