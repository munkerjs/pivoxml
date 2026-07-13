"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { fetchFeedsPage, deleteFeeds, type FeedListRowX } from "./actions";
import { ScheduleCalendar } from "./ScheduleCalendar";

const MATCH_LABELS: Record<string, string> = {
  sku_sku: "SKU → SKU",
  barcode_barcode: "Barkod → Barkod",
  xmlid_sku: "XML ID → SKU",
  xmlid_barcode: "XML ID → Barkod",
};

/** "28 dk önce" / "5 dk sonra" tarzı relatif zaman. mode="ago" geçmiş, "in" gelecek. */
function fmtRel(v: string | Date | null | undefined, mode: "ago" | "in"): string {
  if (!v) return "—";
  const t = typeof v === "string" ? Date.parse(v) : v.getTime();
  if (!Number.isFinite(t)) return "—";
  const suffix = mode === "ago" ? "önce" : "sonra";
  const diff = mode === "ago" ? Date.now() - t : t - Date.now();
  if (diff < 60_000) return mode === "ago" ? "az önce" : "birazdan";
  const m = Math.floor(diff / 60_000);
  if (m < 60) return `${m} dk ${suffix}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} saat ${suffix}`;
  const d = Math.floor(h / 24);
  return `${d} gün ${suffix}`;
}

function absTitle(v: string | Date | null | undefined): string | undefined {
  if (!v) return undefined;
  const t = typeof v === "string" ? Date.parse(v) : v.getTime();
  return Number.isFinite(t) ? new Date(t).toLocaleString("tr-TR") : undefined;
}

export function FeedsGrid() {
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);

  const columns = useMemo<ColumnDef<FeedListRowX, unknown>[]>(() => [
    { accessorKey: "name", header: "Feed Adı", cell: ({ row }) => <Link href={`/feeds/${row.original.id}`} className="font-medium text-foreground hover:underline">{row.original.name}</Link> },
    { accessorKey: "supplierName", header: "Tedarikçi", enableSorting: false, cell: ({ row }) => <Link href={`/feeds/${row.original.id}`} className="hover:underline">{row.original.supplierName ?? "—"}</Link> },
    { accessorKey: "matchMethod", header: "Eşleştirme", enableSorting: false, cell: ({ getValue }) => MATCH_LABELS[getValue() as string] ?? String(getValue()) },
    { accessorKey: "lastRunAt", header: "Son Güncelleme", enableSorting: false, cell: ({ row }) => {
      const v = row.original.lastRunAt;
      return v
        ? <span className="text-muted-foreground" title={absTitle(v)}>{fmtRel(v, "ago")}</span>
        : <span className="text-muted-foreground">Hiç</span>;
    } },
    { accessorKey: "nextRunAt", header: "Sonraki Senkron", enableSorting: false, cell: ({ row }) => {
      const f = row.original;
      if (f.nextRunAt) return <span className="text-foreground" title={absTitle(f.nextRunAt)}>{fmtRel(f.nextRunAt, "in")}</span>;
      if (!f.status) return <span className="text-muted-foreground">—</span>;
      if (!f.scheduleStatus) return <Badge variant="secondary">Zamanlama kapalı</Badge>;
      return <span className="text-muted-foreground">Manuel</span>;
    } },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], []);

  const rowActions = (f: FeedListRowX): RowAction[] => [
    { label: "Düzenle", onClick: () => router.push(`/feeds/${f.id}`) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${f.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deleteFeeds([f.id]); toast.success("Silindi"); setReloadKey((k) => k + 1); }
      catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <DataGrid<FeedListRowX>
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
