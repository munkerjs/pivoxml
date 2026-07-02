"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import type { ChannelRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { fetchChannelsPage, deleteChannels } from "./actions";
import { ChannelForm } from "./ChannelForm";

const AUTH_LABEL: Record<string, string> = { app_password: "Application Password", rest_api: "REST API Anahtarı" };
const PLATFORM_LABEL: Record<string, string> = { woocommerce: "WooCommerce", smartstore: "SmartStore" };
const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

export function ChannelsGrid() {
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<ChannelRow | null>(null);
  const [creating, setCreating] = useState(false);
  const reload = () => setReloadKey((k) => k + 1);

  const columns = useMemo<ColumnDef<ChannelRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Site Adı", cell: ({ row }) => <Link href={`/channels/${row.original.id}`} className="font-medium text-foreground hover:underline">{row.original.name}</Link> },
    { accessorKey: "type", header: "Tür", enableSorting: false, cell: ({ row }) => <Badge variant="secondary">{PLATFORM_LABEL[row.original.type] ?? row.original.type}</Badge> },
    { accessorKey: "storeUrl", header: "Mağaza URL", enableSorting: false, cell: ({ getValue }) => <span className="break-all font-mono text-xs text-muted-foreground">{(getValue() as string) || "—"}</span> },
    { accessorKey: "authMethod", header: "Kimlik", enableSorting: false, cell: ({ row }) => row.original.type === "smartstore" ? "Public/Secret Key" : (AUTH_LABEL[row.original.authMethod] ?? row.original.authMethod) },
    { accessorKey: "lastConnectedAt", header: "Son Bağlantı", enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{fmtDate(row.original.lastConnectedAt)}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], []);

  const rowActions = (c: ChannelRow): RowAction[] => [
    { label: "Düzenle", onClick: () => setEditing(c) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${c.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deleteChannels([c.id]); toast.success("Silindi"); reload(); } catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <>
      <DataGrid<ChannelRow>
        columns={columns}
        fetcher={fetchChannelsPage}
        getRowId={(c) => c.id}
        enableSelection
        rowActions={rowActions}
        reloadKey={reloadKey}
        searchPlaceholder="Site ara…"
        toolbarLeft={<Button size="sm" onClick={() => setCreating(true)}><Plus className="size-4" /> Yeni Site</Button>}
        bulkActions={[{ label: "Seçilenleri sil", run: deleteChannels, confirm: "Seçili siteler silinsin mi?" }]}
      />
      <Modal open={creating} onClose={() => setCreating(false)} title="Yeni Site" className="max-w-2xl">
        <ChannelForm onDone={() => { setCreating(false); reload(); }} />
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Siteyi Düzenle" className="max-w-2xl">
        {editing && <ChannelForm channel={editing} onDone={() => { setEditing(null); reload(); }} />}
      </Modal>
    </>
  );
}
