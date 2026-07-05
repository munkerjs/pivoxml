"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { AiUsageRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { fetchAiUsage } from "./actions";

const FEATURE_LABEL: Record<string, string> = {
  ai_visibility: "AI Görünürlük", blog_image: "Blog Görsel", blog: "Blog", analysis: "Ürün Analizi", taxonomy: "Taksonomi",
};
const featLabel = (f: string | null) => (f ? FEATURE_LABEL[f] ?? f : "Genel");

const FEATURE_OPTIONS = [{ value: "", label: "Tümü" }, ...Object.entries(FEATURE_LABEL).map(([value, label]) => ({ value, label }))];

export function AiUsageLog() {
  const [filters, setFilters] = React.useState<{ status: string; feature: string }>({ status: "", feature: "" });
  const [df, setDf] = React.useState(filters);
  const [reloadKey, setReloadKey] = React.useState(0);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    return fetchAiUsage({ pageIndex: q.pageIndex, pageSize: q.pageSize }, { status: filters.status || undefined, feature: filters.feature || undefined });
  }, [filters]);

  const columns = React.useMemo<ColumnDef<AiUsageRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Tarih", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-xs">{new Date(row.original.createdAt).toLocaleString("tr-TR")}</span> },
    { accessorKey: "tenantName", header: "Müşteri", enableSorting: false, cell: ({ row }) => row.original.tenantName ?? "—" },
    { accessorKey: "feature", header: "İşlem", enableSorting: false, cell: ({ row }) => <Badge variant="secondary">{featLabel(row.original.feature)}</Badge> },
    { accessorKey: "modelId", header: "Model", enableSorting: false, cell: ({ row }) => <span className="text-xs">{row.original.modelId}</span> },
    { accessorKey: "inputTokens", header: "Giriş", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.inputTokens.toLocaleString("tr-TR")}</span> },
    { accessorKey: "outputTokens", header: "Çıkış", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.outputTokens.toLocaleString("tr-TR")}</span> },
    { accessorKey: "costUsd", header: "Maliyet", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">${Number(row.original.costUsd).toFixed(4)}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.status === "error" ? <Badge variant="destructive">Hata</Badge> : <Badge variant="success">OK</Badge> },
  ], []);

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Durum</Label><SearchSelect value={df.status} onChange={(v) => setDf((f) => ({ ...f, status: v }))} options={[{ value: "", label: "Tümü" }, { value: "ok", label: "OK" }, { value: "error", label: "Hata" }]} /></div>
      <div className="space-y-1.5"><Label>İşlem</Label><SearchSelect value={df.feature} onChange={(v) => setDf((f) => ({ ...f, feature: v }))} options={FEATURE_OPTIONS} /></div>
    </div>
  );
  const activeCount = (filters.status ? 1 : 0) + (filters.feature ? 1 : 0);

  return (
    <DataGrid
      columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reloadKey}
      filtersSlot={filtersSlot} activeFilterCount={activeCount}
      onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }}
      onClearFilters={() => { const n = { status: "", feature: "" }; setDf(n); setFilters(n); setReloadKey((k) => k + 1); }}
    />
  );
}
