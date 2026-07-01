"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedRunRow } from "@velocity/db";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { RunEventsGrid } from "./RunEventsGrid";
import { fetchRunsPage, deleteRuns, cancelRunFromLogs } from "./actions";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  success: { label: "Başarılı", variant: "success" },
  running: { label: "Çalışıyor", variant: "secondary" },
  error: { label: "Başarısız", variant: "destructive" },
  canceled: { label: "İptal Edildi", variant: "outline" },
};
const fmt = (d: Date | string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");
function dur(a: Date | string, b: Date | string | null): string {
  if (!b) return "—";
  const ms = new Date(b).getTime() - new Date(a).getTime();
  if (ms < 0) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} sn` : `${Math.floor(s / 60)} dk ${s % 60} sn`;
}

export function RunsGrid({ feedId, initialData }: { feedId: string; initialData?: { rows: FeedRunRow[]; total: number } }) {
  const [detailRunId, setDetailRunId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const columns = useMemo<ColumnDef<FeedRunRow, unknown>[]>(() => [
    { accessorKey: "status", header: "Durum", cell: ({ row }) => { const s = STATUS[row.original.status] ?? STATUS.running; return <Badge variant={s.variant}>{s.label}</Badge>; } },
    { accessorKey: "startedAt", header: "Başlangıç", cell: ({ row }) => fmt(row.original.startedAt) },
    { accessorKey: "finishedAt", header: "Bitiş", enableSorting: false, cell: ({ row }) => fmt(row.original.finishedAt) },
    { id: "dur", header: "Süre", enableSorting: false, cell: ({ row }) => dur(row.original.startedAt, row.original.finishedAt) },
    { accessorKey: "readCount", header: "Okunan", cell: ({ getValue }) => (getValue() as number) || "—" },
    { accessorKey: "insertedCount", header: "Eklenen", cell: ({ getValue }) => <span className="text-emerald-600">+{getValue() as number}</span> },
    { id: "upd", header: "Güncellenen", enableSorting: false, cell: ({ row }) => row.original.updatedCount },
    { accessorKey: "skippedCount", header: "Atlanan", cell: ({ getValue }) => getValue() as number },
    { id: "err", header: "Hata", enableSorting: false, cell: ({ row }) => row.original.errorMessage ? <span className="text-destructive">{row.original.errorMessage}</span> : "" },
  ], []);

  const rowActions = (r: FeedRunRow): RowAction[] => {
    const acts: RowAction[] = [{ label: "Detay", onClick: () => setDetailRunId(r.id) }];
    if (r.status === "running") acts.push({ label: "İptal Et", danger: true, onClick: async () => { await cancelRunFromLogs(r.feedId); setReloadKey((k) => k + 1); } });
    acts.push({ label: "Sil", danger: true, onClick: async () => { if (await confirmDialog({ text: "Bu log kaydı silinecek. Devam edilsin mi?", danger: true, confirmText: "Evet, sil" })) { await deleteRuns([r.id]); setReloadKey((k) => k + 1); } } });
    return acts;
  };

  return (
    <>
      <DataGrid<FeedRunRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchRunsPage(feedId, q)}
        getRowId={(r) => r.id}
        hideSearch
        enableSelection
        bulkActions={[{ label: "Seçilenleri sil", run: deleteRuns, confirm: "Seçili log kayıtları silinsin mi?" }]}
        rowActions={rowActions}
        reloadKey={reloadKey}
        initialData={reloadKey === 0 ? initialData : undefined}
      />
      <Modal open={!!detailRunId} onClose={() => setDetailRunId(null)} title="Çalıştırma Detayı (sorunlar)" className="max-w-5xl">
        {detailRunId && <RunEventsGrid feedId={feedId} runId={detailRunId} />}
      </Modal>
    </>
  );
}
