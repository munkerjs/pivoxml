"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import type { UserRow } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { fetchUsersPage, togglePlatformAdmin, bulkDeleteUsers } from "./actions";

export default function AdminUsersPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const refetch = () => setReloadKey((k) => k + 1);

  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(() => [
    { accessorKey: "email", header: "E-posta" },
    { accessorKey: "name", header: "Ad", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "memberCount", header: "Müşteri", enableSorting: false },
    {
      accessorKey: "isPlatformAdmin", header: "Platform Admin", enableSorting: false,
      cell: ({ getValue }) => getValue()
        ? <Badge variant="success">Evet</Badge>
        : <Badge variant="secondary">Hayır</Badge>,
    },
  ], []);

  const rowActions = (u: UserRow): RowAction[] => [
    {
      label: u.isPlatformAdmin ? "Admin'i kaldır" : "Admin yap",
      onClick: async () => {
        try { await togglePlatformAdmin(u.id, !u.isPlatformAdmin); toast.success("Güncellendi"); refetch(); }
        catch { toast.error("İşlem başarısız"); }
      },
    },
    {
      label: "Sil",
      danger: true,
      onClick: async () => {
        if (!(await confirmDialog({ text: `${u.email} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
        try { await bulkDeleteUsers([u.id]); toast.success("Silindi"); refetch(); }
        catch { toast.error("İşlem başarısız"); }
      },
    },
  ];

  return (
    <div>
      <PageHeader title="Kullanıcılar" parent="Yönetim" parentHref="/admin" />
      <Card>
        <CardContent>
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
        </CardContent>
      </Card>
    </div>
  );
}
