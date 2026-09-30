"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { MonitorRun } from "@/lib/syncMonitor/state";
import type { ForceSyncProgress } from "@/lib/manualSync/progress";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import RunDetails from "./RunDetails";

type ActivityRow = MonitorRun & { label: string; status: string; progress: number };
const sources: Record<string, string> = { "stock-zero": "Stok sıfırlama", "feed-sync": "Feed sonrası senkronizasyon", feed: "Feed sonrası senkronizasyon", manual: "Manuel senkronizasyon", "manual-sync": "Manuel senkronizasyon", "cron-sync": "Otomatik senkronizasyon", "site-drain": "Otomatik senkronizasyon", automatic: "Otomatik senkronizasyon", cron: "Otomatik senkronizasyon" };
const date = (value: number | null) => value == null ? "—" : new Date(value).toLocaleString("tr-TR");

export default function RunActivity({ channelId, runs, manual, observedAt, stale }: {
  channelId: string; runs: MonitorRun[]; manual: ForceSyncProgress | null; observedAt: number; stale: boolean;
}) {
  const [tab, setTab] = useState("active");
  const [selectedRun, setSelectedRun] = useState<MonitorRun | null>(null);
  const rows = useMemo<ActivityRow[]>(() => runs.map(run => ({
    ...run,
    label: sources[run.source] ?? "Senkronizasyon",
    status: run.state === "interrupted" ? "Kesildi / güncel sinyal yok" : run.state === "done" ? (run.failed ? "Hatalarla tamamlandı" : "Tamamlandı") : stale ? "Son gözlemde çalışıyordu" : run.phase === "preparing" ? "Hazırlanıyor" : run.phase === "waiting" ? "Bekliyor" : "Gönderiliyor",
    progress: run.total ? Math.min(100, Math.round(run.processed / run.total * 100)) : 0,
  })), [runs, stale]);
  const columns = useMemo<ColumnDef<ActivityRow, unknown>[]>(() => [
    { accessorKey: "label", header: "İşlem", cell: ({ row }) => <span className="block min-w-40 font-medium">{row.original.label}</span> },
    { accessorKey: "status", header: "Durum", cell: ({ row }) => <Badge variant={row.original.state === "interrupted" || row.original.failed > 0 ? "destructive" : row.original.state === "running" ? "secondary" : "outline"}>{row.original.status}</Badge> },
    { accessorKey: "progress", header: "İlerleme", cell: ({ row: { original: run } }) => <div className="min-w-36 space-y-1"><div className="flex justify-between gap-3 text-xs"><span>{run.processed.toLocaleString("tr-TR")} / {run.total.toLocaleString("tr-TR")} işlendi</span><span>%{run.progress}</span></div><progress aria-label="İş ilerlemesi" className="h-1.5 w-full accent-primary" max={100} value={run.progress} /></div> },
    { accessorKey: "sent", header: "Gönderilen" },
    { accessorKey: "failed", header: "Hata" },
    ...([ ["startedAt", "Başlangıç"], ["finishedAt", "Bitiş"], ["updatedAt", "Son sinyal"] ] as const).map(([key, header]) => ({ accessorKey: key, header, cell: ({ row }: { row: { original: ActivityRow } }) => <span className="whitespace-nowrap text-xs">{date(row.original[key])}</span> })),
    { id: "actions", header: "İşlemler", enableSorting: false, enableHiding: false, cell: ({ row }) => <Button size="sm" variant="outline" onClick={() => setSelectedRun(row.original)}>Detaylar</Button> },
  ], []);
  const active = rows.filter(run => run.state === "running");
  const completed = rows.filter(run => run.state !== "running");
  const fetchRows = (items: ActivityRow[]) => async (query: DataGridQuery) => {
    const search = query.globalFilter.trim().toLocaleLowerCase("tr-TR");
    const filtered = items.filter(run => !search || `${run.label} ${run.status}`.toLocaleLowerCase("tr-TR").includes(search));
    const sort = query.sorting.length ? query.sorting : [{ id: "startedAt", desc: true }];
    filtered.sort((a, b) => {
      for (const { id, desc } of sort) {
        const left = a[id as keyof ActivityRow];
        const right = b[id as keyof ActivityRow];
        const result = typeof left === "number" && typeof right === "number" ? left - right : String(left ?? "").localeCompare(String(right ?? ""), "tr");
        if (result) return desc ? -result : result;
      }
      return b.startedAt - a.startedAt || a.id.localeCompare(b.id);
    });
    return { rows: filtered.slice(query.pageIndex * query.pageSize, (query.pageIndex + 1) * query.pageSize), total: filtered.length };
  };
  return <div className="min-w-0 space-y-3">
    <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <TabsList aria-label="Gönderim hareketleri"><TabsTrigger value="active">Aktif <Badge variant="secondary">{active.length + (manual ? 1 : 0)}</Badge></TabsTrigger><TabsTrigger value="completed">Tamamlananlar <Badge variant="secondary">{completed.length}</Badge></TabsTrigger></TabsList>
      {([ ["active", active], ["completed", completed] ] as const).map(([value, items]) => <TabsContent key={value} value={value} className="min-w-0 space-y-3">
        {value === "active" && manual && <div className="rounded-md border bg-muted/30 p-3 text-sm"><Badge variant="secondary">Kuyrukta</Badge><span className="ml-2 font-medium">Manuel senkronizasyon</span><p className="mt-2 text-xs text-muted-foreground">{manual.total.toLocaleString("tr-TR")} ürün · Kuyruğa alınma: {date(manual.startedAt)}. İşlem başladığında ilerleme ve ürün ayrıntıları tabloda görünecek.</p></div>}
        {tab === value && <div className="min-w-0 overflow-x-auto"><DataGrid<ActivityRow> columns={columns} fetcher={fetchRows(items)} getRowId={run => run.id} reloadKey={observedAt + Number(stale)} enableSelection={false} enableColumnToggle defaultSort={[{ id: "startedAt", desc: true }]} defaultColumnVisibility={{ updatedAt: false }} searchPlaceholder="İşlem veya durum ara…" /></div>}
      </TabsContent>)}
    </Tabs>
    <p className="text-xs text-muted-foreground">Yakın tarihli işlem kayıtları gösterilir. İşlenen sayısına gönderim yapılmadan atlanan ürünler de dahildir. Kesilen ve hatalı işler Tamamlananlar sekmesinde durumlarıyla gösterilir.</p>
    {selectedRun && <RunDetails key={selectedRun.id} channelId={channelId} run={selectedRun} onClose={() => setSelectedRun(null)} />}
  </div>;
}
