"use client";
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Play, Pause, RotateCcw, Trash2, ChevronsUp, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getQueueOverview, getJobs, retryJob, removeJob, promoteJob, setQueuePaused, retryAllFailed, clearFailed,
  type QueueOverview, type JobRow, type JobState,
} from "./actions";

const STATE_TABS: { key: JobState; label: string }[] = [
  { key: "failed", label: "Başarısız" },
  { key: "active", label: "Aktif" },
  { key: "waiting", label: "Bekleyen" },
  { key: "delayed", label: "Gecikmeli" },
  { key: "completed", label: "Tamamlanan" },
];

const COUNT_CARDS: { key: string; label: string }[] = [
  { key: "waiting", label: "Bekleyen" },
  { key: "active", label: "Aktif" },
  { key: "delayed", label: "Gecikmeli" },
  { key: "failed", label: "Başarısız" },
  { key: "completed", label: "Tamamlanan" },
];

const fmt = (ms: number | null) => (ms ? new Date(ms).toLocaleString("tr-TR") : "—");

export function QueuePanel() {
  const [ov, setOv] = useState<QueueOverview | null>(null);
  const [state, setState] = useState<JobState>("failed");
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (st: JobState) => {
    const [o, j] = await Promise.all([getQueueOverview(), getJobs(st)]);
    setOv(o); setJobs(j);
  }, []);

  useEffect(() => {
    refresh(state);
    const t = setInterval(() => refresh(state), 5000);
    return () => clearInterval(t);
  }, [state, refresh]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); toast.success(msg); await refresh(state); }
    catch { toast.error("İşlem başarısız"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {/* Worker sağlığı + kuyruk kontrolleri */}
      <div className="flex flex-wrap items-center gap-3">
        {ov && (
          <Badge variant={ov.workerAlive ? "success" : "destructive"} className="gap-1.5">
            <Circle className={`size-2 fill-current ${ov.workerAlive ? "" : "animate-pulse"}`} />
            {ov.workerAlive ? "Worker çalışıyor" : "Worker durdu"}
          </Badge>
        )}
        {ov && <span className="text-xs text-muted-foreground">Son sinyal: {fmt(ov.workerLastBeat)}</span>}
        {ov?.paused && <Badge variant="secondary">Kuyruk duraklatıldı</Badge>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => refresh(state)}><RefreshCw className="size-4" /> Yenile</Button>
          {ov && (ov.paused
            ? <Button variant="outline" size="sm" disabled={busy} onClick={() => act(() => setQueuePaused(false), "Kuyruk devam ettirildi")}><Play className="size-4" /> Devam Ettir</Button>
            : <Button variant="outline" size="sm" disabled={busy} onClick={() => act(() => setQueuePaused(true), "Kuyruk duraklatıldı")}><Pause className="size-4" /> Duraklat</Button>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={() => act(async () => { const r = await retryAllFailed(); toast.message(`${r.count} iş tekrar denendi`); }, "Tamam")}><RotateCcw className="size-4" /> Başarısızları Tekrar Dene</Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => act(async () => { const r = await clearFailed(); toast.message(`${r.count} iş silindi`); }, "Tamam")}><Trash2 className="size-4" /> Başarısızları Temizle</Button>
        </div>
      </div>

      {/* Sayaç kartları */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {COUNT_CARDS.map((c) => (
          <Card key={c.key}>
            <CardContent className="py-4">
              <div className="text-xs text-muted-foreground">{c.label}</div>
              <div className="text-2xl font-bold tabular-nums">{ov?.counts[c.key] ?? 0}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* İş listesi */}
      <Tabs value={state} onValueChange={(v) => setState(v as JobState)}>
        <TabsList>
          {STATE_TABS.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label} <Badge variant="secondary" className="ml-1.5">{ov?.counts[t.key] ?? 0}</Badge>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Feed</th>
                  <th className="px-3 py-2 font-medium">Tetik</th>
                  <th className="px-3 py-2 font-medium">Deneme</th>
                  <th className="px-3 py-2 font-medium">Zaman</th>
                  <th className="px-3 py-2 font-medium">Detay</th>
                  <th className="px-3 py-2 text-right font-medium">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {jobs.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">Bu durumda iş yok.</td></tr>}
                {jobs.map((j) => (
                  <tr key={j.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-xs">{j.feedId.slice(0, 8)}…</td>
                    <td className="px-3 py-2">{j.trigger === "scheduled" ? "Zamanlı" : "Manuel"}</td>
                    <td className="px-3 py-2 tabular-nums">{j.attemptsMade}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(j.finishedOn ?? j.processedOn ?? j.timestamp)}</td>
                    <td className="max-w-[280px] truncate px-3 py-2 text-xs text-destructive" title={j.failedReason ?? ""}>{j.failedReason ?? "—"}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        {j.state === "failed" && <Button variant="ghost" size="sm" disabled={busy} onClick={() => act(() => retryJob(j.id), "Tekrar denendi")} title="Tekrar dene"><RotateCcw className="size-4" /></Button>}
                        {j.state === "delayed" && <Button variant="ghost" size="sm" disabled={busy} onClick={() => act(() => promoteJob(j.id), "Öne alındı")} title="Öne al"><ChevronsUp className="size-4" /></Button>}
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => act(() => removeJob(j.id), "Silindi")} title="Sil"><Trash2 className="size-4 text-destructive" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
