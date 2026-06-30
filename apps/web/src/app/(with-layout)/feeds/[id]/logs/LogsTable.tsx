"use client";
import React, { useState } from "react";
import type { FeedRunRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { RunEventsGrid } from "./RunEventsGrid";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" }> = {
  success: { label: "Başarılı", variant: "success" },
  running: { label: "Çalışıyor", variant: "secondary" },
  error: { label: "Hata", variant: "destructive" },
};

export function LogsTable({ runs }: { feedId: string; runs: FeedRunRow[] }) {
  const [detailRunId, setDetailRunId] = useState<string | null>(null);

  const fmt = (d: Date | string) => new Date(d).toLocaleString("tr-TR");
  const columns: SimpleColumn<FeedRunRow>[] = [
    { id: "started", header: "Zaman", sortValue: (r) => new Date(r.startedAt).getTime(), cell: (r) => fmt(r.startedAt) },
    { id: "trigger", header: "Tetikleyen", sortValue: (r) => r.trigger, cell: (r) => (r.trigger === "manual" ? "Manuel" : "Zamanlı") },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => { const s = STATUS[r.status] ?? STATUS.running; return <Badge variant={s.variant}>{s.label}</Badge>; } },
    { id: "read", header: "Okunan", sortValue: (r) => r.readCount, cell: (r) => r.readCount },
    { id: "ins", header: "Eklenen", sortValue: (r) => r.insertedCount, cell: (r) => r.insertedCount },
    { id: "upd", header: "Güncellenen", sortValue: (r) => r.updatedCount, cell: (r) => r.updatedCount },
    { id: "skip", header: "Atlanan", sortValue: (r) => r.skippedCount, cell: (r) => r.skippedCount },
    { id: "__act", header: "", className: "text-right", cell: (r) => <Button variant="outline" size="sm" onClick={() => setDetailRunId(r.id)}>Detay</Button> },
  ];

  return (
    <>
      <SimpleGrid rows={runs} getRowId={(r) => r.id} columns={columns}
        searchText={(r) => `${r.trigger} ${r.status}`} searchPlaceholder="Log ara..."
        emptyText="Son 14 günde çalıştırma kaydı yok." />
      <Modal open={!!detailRunId} onClose={() => setDetailRunId(null)} title="Çalıştırma Detayı (sorunlar)" className="max-w-5xl">
        {detailRunId && <RunEventsGrid runId={detailRunId} />}
      </Modal>
    </>
  );
}
