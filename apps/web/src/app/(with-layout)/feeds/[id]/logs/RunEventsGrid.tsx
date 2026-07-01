"use client";
import React, { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedRunEventRow } from "@velocity/db";
import { FileSpreadsheet } from "lucide-react";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtVat, currencySymbol } from "@/lib/feeds/format";
import { fetchRunEventsPage } from "./actions";

const TYPE_LABEL: Record<string, string> = {
  skipped_no_match: "Eşleşme yok", skipped_rule: "Kuralla atlandı", skipped_no_value: "MatchValue boş",
  mapping_failed: "Eşleştirme başarısız", http_error: "HTTP hatası", parse_error: "Ayrıştırma hatası", error: "Hata",
};

export function RunEventsGrid({ feedId, runId }: { feedId: string; runId: string }) {
  const columns = useMemo<ColumnDef<FeedRunEventRow, unknown>[]>(() => [
    { id: "type", header: "Tür", enableSorting: false, cell: ({ row }) => <Badge variant={row.original.level === "error" ? "destructive" : "secondary"}>{TYPE_LABEL[row.original.type] ?? row.original.type}</Badge> },
    { accessorKey: "productName", header: "Ürün Adı", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productSku", header: "SKU", enableSorting: false, cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) ?? "—"}</span> },
    { accessorKey: "productPrice", header: "Fiyat", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productCurrency", header: "Para Birimi", enableSorting: false, cell: ({ row }) => row.original.productCurrency ? `${currencySymbol(row.original.productCurrency)} ${row.original.productCurrency}` : "—" },
    { accessorKey: "productStock", header: "Stok", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productStockUnit", header: "Stok Birimi", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productVat", header: "KDV", enableSorting: false, cell: ({ row }) => fmtVat(row.original.productVat) },
    { accessorKey: "productRef", header: "Eşleştirme", enableSorting: false, cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) ?? "—"}</span> },
    { accessorKey: "message", header: "Açıklama", enableSorting: false, cell: ({ getValue }) => <span className="text-muted-foreground">{(getValue() as string) ?? ""}</span> },
  ], []);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button asChild variant="outline" size="sm">
          <a href={`/feeds/${feedId}/logs/export?runId=${runId}`} download>
            <FileSpreadsheet className="size-4" /> Excel&apos;e Aktar
          </a>
        </Button>
      </div>
      <DataGrid<FeedRunEventRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchRunEventsPage(runId, q)}
        getRowId={(e) => e.id}
        searchPlaceholder="Ürün adı / SKU ile ara…"
      />
    </div>
  );
}
