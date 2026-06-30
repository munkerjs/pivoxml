"use client";
import React, { useState } from "react";
import type { FeedRunRow, FeedRunEventRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { fetchRunEvents } from "./actions";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" }> = {
  success: { label: "Başarılı", variant: "success" },
  running: { label: "Çalışıyor", variant: "secondary" },
  error: { label: "Hata", variant: "destructive" },
};
const TYPE_LABEL: Record<string, string> = {
  skipped_no_match: "Eşleşme yok", skipped_rule: "Kuralla atlandı", skipped_no_value: "MatchValue boş",
  mapping_failed: "Eşleştirme başarısız", http_error: "HTTP hatası", parse_error: "Ayrıştırma hatası", error: "Hata",
};

export function LogsTable({ feedId, runs }: { feedId: string; runs: FeedRunRow[] }) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<FeedRunEventRow[]>([]);
  const [loading, setLoading] = useState(false);

  const openRun = async (runId: string) => {
    setOpen(true); setLoading(true); setEvents([]);
    try { setEvents(await fetchRunEvents(feedId, runId)); } finally { setLoading(false); }
  };

  const fmt = (d: Date | string) => new Date(d).toLocaleString("tr-TR");
  const columns: SimpleColumn<FeedRunRow>[] = [
    { id: "started", header: "Zaman", sortValue: (r) => new Date(r.startedAt).getTime(), cell: (r) => fmt(r.startedAt) },
    { id: "trigger", header: "Tetikleyen", sortValue: (r) => r.trigger, cell: (r) => (r.trigger === "manual" ? "Manuel" : "Zamanlı") },
    { id: "status", header: "Durum", sortValue: (r) => r.status, cell: (r) => { const s = STATUS[r.status] ?? STATUS.running; return <Badge variant={s.variant}>{s.label}</Badge>; } },
    { id: "read", header: "Okunan", sortValue: (r) => r.readCount, cell: (r) => r.readCount },
    { id: "ins", header: "Eklenen", sortValue: (r) => r.insertedCount, cell: (r) => r.insertedCount },
    { id: "upd", header: "Güncellenen", sortValue: (r) => r.updatedCount, cell: (r) => r.updatedCount },
    { id: "skip", header: "Atlanan", sortValue: (r) => r.skippedCount, cell: (r) => r.skippedCount },
    { id: "__act", header: "", className: "text-right", cell: (r) => <Button variant="outline" size="sm" onClick={() => openRun(r.id)}>Detay</Button> },
  ];

  return (
    <>
      <SimpleGrid rows={runs} getRowId={(r) => r.id} columns={columns}
        searchText={(r) => `${r.trigger} ${r.status}`} searchPlaceholder="Log ara..."
        emptyText="Son 14 günde çalıştırma kaydı yok." />
      <Modal open={open} onClose={() => setOpen(false)} title="Çalıştırma Detayı (sorunlar)">
        {loading ? <p className="text-sm text-muted-foreground">Yükleniyor…</p>
          : events.length === 0 ? <p className="text-sm text-muted-foreground">Bu çalıştırmada sorunlu kayıt yok.</p>
          : (
            <div className="space-y-1.5">
              {events.map((e) => (
                <div key={e.id} className="rounded border p-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge variant={e.level === "error" ? "destructive" : "secondary"}>{TYPE_LABEL[e.type] ?? e.type}</Badge>
                    {e.productRef && <span className="font-mono text-xs">{e.productRef}</span>}
                  </div>
                  <p className="mt-1 text-muted-foreground">{e.message}</p>
                </div>
              ))}
            </div>
          )}
      </Modal>
    </>
  );
}
