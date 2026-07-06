"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReconcileItemRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { fetchReconcileReport } from "./reconcileReportActions";

const tl = (v: string | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }); };
const pct = (v: string | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : `%${n.toFixed(1)}`; };

export function ReconcileReportGrid({ kind }: { kind: "siteonly" | "loss" }) {
  const fetcher = React.useCallback((q: DataGridQuery) => fetchReconcileReport(q, kind), [kind]);

  const columns = React.useMemo<ColumnDef<ReconcileItemRow, unknown>[]>(() => {
    const base: ColumnDef<ReconcileItemRow, unknown>[] = [
      { accessorKey: "channelName", header: "Site", enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{row.original.channelName ?? "—"}</span> },
      { accessorKey: "wooName", header: "Ürün", cell: ({ row }) => <span className="block max-w-[260px] truncate">{row.original.wooName}</span> },
      { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
      { accessorKey: "wooPrice", header: "Site Fiyatı", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.wooPrice)}</span> },
    ];
    if (kind === "loss") base.push(
      { accessorKey: "feedName", header: "Havuz Ürünü", enableSorting: false, cell: ({ row }) => <span className="block max-w-[220px] truncate text-muted-foreground">{row.original.feedName ?? "—"}</span> },
      { accessorKey: "costTry", header: "Net Maliyet", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.costTry)}</span> },
      { accessorKey: "marginPct", header: "Marj", cell: ({ row }) => <span className="tabular-nums font-semibold text-destructive">{pct(row.original.marginPct)}</span> },
    );
    base.push({ accessorKey: "wooStock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.wooStock ?? "—"}</span> });
    return base;
  }, [kind]);

  return <DataGrid<ReconcileItemRow> columns={columns} fetcher={fetcher} getRowId={(r) => r.id} searchPlaceholder="Ürün / SKU ara…" />;
}
