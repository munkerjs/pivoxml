"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "react-toastify";
import type { UserRow } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { DataGrid } from "@/components/common/DataGrid";
import { fetchUsersPage, togglePlatformAdmin, bulkDeleteUsers } from "./actions";

export default function AdminUsersPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const refetch = () => setReloadKey((k) => k + 1);

  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(() => [
    { accessorKey: "email", header: "E-posta" },
    { accessorKey: "name", header: "Ad", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "memberCount", header: "Tenant", enableSorting: false },
    {
      accessorKey: "isPlatformAdmin", header: "Platform Admin", enableSorting: false,
      cell: ({ getValue }) => getValue()
        ? <span className="badge bg-success">Evet</span>
        : <span className="badge bg-secondary">Hayır</span>,
    },
    {
      id: "actions", header: "", enableSorting: false,
      cell: ({ row }) => {
        const u = row.original;
        return (
          <button type="button" className="btn btn-sm btn-outline-primary"
            onClick={async () => {
              try {
                await togglePlatformAdmin(u.id, !u.isPlatformAdmin);
                toast.success("Güncellendi");
                refetch();
              } catch {
                toast.error("İşlem başarısız");
              }
            }}>
            {u.isPlatformAdmin ? "Admin'i kaldır" : "Admin yap"}
          </button>
        );
      },
    },
  ], []);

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
