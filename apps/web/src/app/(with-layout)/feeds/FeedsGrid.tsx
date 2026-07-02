"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import type { FeedListRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { fetchFeedsPage, deleteFeeds } from "./actions";
import { ScheduleCalendar } from "./ScheduleCalendar";

const MATCH_LABELS: Record<string, string> = {
  sku_sku: "SKU → SKU",
  barcode_barcode: "Barkod → Barkod",
  xmlid_sku: "XML ID → SKU",
  xmlid_barcode: "XML ID → Barkod",
};

export function FeedsGrid() {
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);

  const columns = useMemo<ColumnDef<FeedListRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Feed Adı", cell: ({ row }) => <Link href={`/feeds/${row.original.id}`} className="font-medium text-foreground hover:underline">{row.original.name}</Link> },
    { accessorKey: "supplierName", header: "Tedarikçi", enableSorting: false, cell: ({ row }) => <Link href={`/feeds/${row.original.id}`} className="hover:underline">{row.original.supplierName ?? "—"}</Link> },
    { accessorKey: "matchMethod", header: "Eşleştirme", enableSorting: false, cell: ({ getValue }) => MATCH_LABELS[getValue() as string] ?? String(getValue()) },
    { accessorKey: "xmlUrl", header: "XML URL", enableSorting: false, cell: ({ getValue }) => <span className="text-muted-foreground">{(getValue() as string) || "—"}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], []);

  const rowActions = (f: FeedListRow): RowAction[] => [
    { label: "Düzenle", onClick: () => router.push(`/feeds/${f.id}`) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${f.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deleteFeeds([f.id]); toast.success("Silindi"); setReloadKey((k) => k + 1); }
      catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <DataGrid<FeedListRow>
      columns={columns}
      fetcher={fetchFeedsPage}
      getRowId={(f) => f.id}
      enableSelection
      rowActions={rowActions}
      reloadKey={reloadKey}
      searchPlaceholder="Feed ara…"
      toolbarLeft={<ScheduleCalendar />}
      bulkActions={[{ label: "Seçilenleri sil", run: deleteFeeds, confirm: "Seçili feed'ler silinsin mi?" }]}
    />
  );
}
