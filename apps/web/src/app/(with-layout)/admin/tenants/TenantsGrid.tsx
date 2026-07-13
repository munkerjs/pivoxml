"use client";
import React, { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import type { TenantListRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchTenantsPage } from "./actions";

const statusBadge: Record<string, React.ReactNode> = {
  active: <Badge variant="success">Aktif</Badge>,
  onboarding: <Badge variant="secondary">Onboarding</Badge>,
  suspended: <Badge variant="destructive">Askıda</Badge>,
};

export function TenantsGrid() {
  const router = useRouter();
  const columns = useMemo<ColumnDef<TenantListRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Müşteri", enableSorting: false, cell: ({ row }) => <button onClick={() => router.push(`/admin/tenants/${row.original.id}`)} className="font-medium text-primary hover:underline">{row.original.name}</button> },
    { accessorKey: "slug", header: "Slug", enableSorting: false },
    { accessorKey: "packageName", header: "Paket", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "memberCount", header: "Kullanıcı", enableSorting: false },
    { accessorKey: "aiCostUsd", header: "AI Maliyeti", enableSorting: false, cell: ({ getValue }) => <span className="tabular-nums">${(getValue() as number).toFixed(2)}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => statusBadge[getValue() as string] ?? String(getValue()) },
    { accessorKey: "createdAt", header: "Kayıt", enableSorting: false, cell: ({ getValue }) => new Date(getValue() as string).toLocaleDateString("tr-TR") },
  ], []);

  const rowActions = (t: TenantListRow): RowAction[] => [
    { label: "Detay", onClick: () => router.push(`/admin/tenants/${t.id}`) },
  ];

  return (
    <DataGrid<TenantListRow>
      columns={columns}
      fetcher={fetchTenantsPage}
      getRowId={(t) => t.id}
      rowActions={rowActions}
      searchPlaceholder="Müşteri ara…"
    />
  );
}
