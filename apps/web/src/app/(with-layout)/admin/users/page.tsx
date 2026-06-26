"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "react-toastify";
import type { UserRow } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { DataGrid } from "@/components/common/DataGrid";
import type { RowAction } from "@/components/common/DataGrid";
import { fetchUsersPage, togglePlatformAdmin, bulkDeleteUsers } from "./actions";

export default function AdminUsersPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const refetch = () => setReloadKey((k) => k + 1);

  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(() => [
    { accessorKey: "email", header: "E-posta" },
    { accessorKey: "name", header: "Ad", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "memberCount", header: "İşletme", enableSorting: false },
    {
      accessorKey: "isPlatformAdmin", header: "Platform Admin", enableSorting: false,
      cell: ({ getValue }) => getValue()
        ? <span className="badge bg-success">Evet</span>
        : <span className="badge bg-secondary">Hayır</span>,
    },
  ], []);

  const rowActions = (u: UserRow): RowAction[] => [
    {
      label: u.isPlatformAdmin ? "Admin'i kaldır" : "Admin yap",
      onClick: async () => {
        try {
          await togglePlatformAdmin(u.id, !u.isPlatformAdmin);
          toast.success("Güncellendi");
          refetch();
        } catch {
          toast.error("İşlem başarısız");
        }
      },
    },
    {
      label: "Sil",
      danger: true,
      onClick: async () => {
        if (!window.confirm(`${u.email} silinsin mi?`)) return;
        try {
          await bulkDeleteUsers([u.id]);
          toast.success("Silindi");
          refetch();
        } catch {
          toast.error("İşlem başarısız");
        }
      },
    },
  ];

  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Kullanıcılar" parent="Yönetim" parentHref="/admin" />
        <div className="card">
          <div className="card-body">
            <DataGrid<UserRow>
              columns={columns}
              fetcher={fetchUsersPage}
              getRowId={(u) => u.id}
              enableSelection
              rowActions={rowActions}
              reloadKey={reloadKey}
              searchPlaceholder="E-posta veya ad ara…"
              bulkActions={[{ label: "Seçilenleri sil", run: bulkDeleteUsers, confirm: "Seçili kullanıcılar silinsin mi?" }]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
