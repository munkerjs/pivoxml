"use client";
import React from "react";
import { toast } from "sonner";
import { Activity, Pause, Play, RotateCcw, RefreshCw, CalendarClock, FileClock, ListTree, Trash2, ArrowUpToLine, Ban } from "lucide-react";
import type { BlogPlanAdminRow } from "@velocity/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { getMobeseOverview, pauseQueue, retryQueueFailed, getContentPlans, getLiveJobs, jobAction, forceCancelJob, type MobeseOverview, type LiveJobRow } from "./actions";

const ago = (ms: number | null) => {
  if (ms == null) return "—";
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return `${s} sn önce`;
  if (s < 3600) return `${Math.round(s / 60)} dk önce`;
  return `${Math.round(s / 3600)} sa önce`;
};

const inMin = (ms: number | null) => {
  if (ms == null) return "—";
  const s = Math.round((ms - Date.now()) / 1000);
  if (s <= 0) return "şimdi";
  if (s < 60) return `${s} sn sonra`;
  if (s < 3600) return `${Math.round(s / 60)} dk sonra`;
  return `${Math.round(s / 3600)} sa sonra`;
};

const STATE_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" | "success" }> = {
  active: { label: "Çalışıyor", variant: "success" },
  waiting: { label: "Bekliyor", variant: "secondary" },
  delayed: { label: "Zamanlanmış", variant: "outline" },
  failed: { label: "Hatalı", variant: "destructive" },
  completed: { label: "Bitti", variant: "outline" },
};

const TRIGGER_TR: Record<string, string> = { manual: "elle", cron: "zamanlayıcı", schedule: "zamanlayıcı", auto: "otomatik" };

function Stat({ label, value, tone }: { label: string; value: number; tone: "muted" | "blue" | "amber" | "red" | "green" }) {
  const color = { muted: "text-foreground", blue: "text-sky-600", amber: "text-amber-600", red: "text-destructive", green: "text-emerald-600" }[tone];
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${value > 0 || tone === "green" ? color : "text-muted-foreground"}`}>{value.toLocaleString("tr-TR")}</div>
    </div>
  );
}

export function MobeseBoard() {
  const [ov, setOv] = React.useState<MobeseOverview | null>(null);
  const [plans, setPlans] = React.useState<BlogPlanAdminRow[]>([]);
  const [jobs, setJobs] = React.useState<LiveJobRow[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = React.useState<number | null>(null);

  const refresh = React.useCallback(async () => {
    try { const o = await getMobeseOverview(); setOv(o); setUpdatedAt(Date.now()); } catch { /* sessiz */ }
    try { setJobs(await getLiveJobs()); } catch { /* sessiz */ }
  }, []);

  React.useEffect(() => {
    refresh();
    getContentPlans().then(setPlans).catch(() => setPlans([]));
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [refresh]);

  const doPause = async (key: string, paused: boolean) => {
    setBusy(key); await pauseQueue(key, paused); await refresh(); setBusy(null);
    toast.success(paused ? "Kuyruk duraklatıldı" : "Kuyruk devam ediyor");
  };
  const doJob = async (queueKey: string, id: string, action: "retry" | "remove" | "promote") => {
    const r = await jobAction(queueKey, id, action);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(action === "retry" ? "Yeniden kuyruğa alındı" : action === "remove" ? "İş silindi" : "Öne alındı");
    refresh();
  };
  const doRetry = async (key: string) => {
    setBusy(key); const r = await retryQueueFailed(key); await refresh(); setBusy(null);
    toast.success(`${r.count} başarısız iş yeniden kuyruğa alındı`);
  };
  const doForceCancel = async (queueKey: string, id: string) => {
    if (!window.confirm("Bu çalışan işi ZORLA iptal etmek istediğinize emin misiniz? Feed kilidi açılır ve iş kuyruktan kaldırılır.")) return;
    const r = await forceCancelJob(queueKey, id);
    if (!r.ok) { toast.error(r.error ?? "İptal başarısız"); return; }
    toast.success("İş zorla iptal edildi");
    refresh();
  };

  const worker = ov?.worker;
  const t = ov?.totals ?? { waiting: 0, active: 0, delayed: 0, failed: 0 };
  const sched = ov?.scheduled ?? { feeds: 0, scrape: 0, blog: 0, visibility: 0 };

  return (
    <div className="space-y-4">
      {/* Worker durumu — komuta bandı */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${worker?.alive ? "border-emerald-500/30 bg-emerald-500/5" : "border-destructive/30 bg-destructive/5"}`}>
        <div className="flex items-center gap-3">
          <span className={`relative flex size-3`}>
            {worker?.alive && <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
            <span className={`relative inline-flex size-3 rounded-full ${worker?.alive ? "bg-emerald-500" : "bg-destructive"}`} />
          </span>
          <div>
            <div className="flex items-center gap-2 font-semibold"><Activity className="size-4" /> Worker {worker?.alive ? "ÇALIŞIYOR" : "DURMUŞ"}</div>
            <div className="text-xs text-muted-foreground">Son sinyal: {ago(worker?.lastBeat ?? null)}{worker && !worker.alive && " · worker'ı başlatın: pnpm --filter @velocity/web worker"}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Güncelleme: {ago(updatedAt)}</span>
          <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="size-4" /> Yenile</Button>
        </div>
      </div>

      {/* Toplam durum */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Bekleyen" value={t.waiting} tone="blue" />
        <Stat label="Aktif" value={t.active} tone="amber" />
        <Stat label="Gecikmeli" value={t.delayed} tone="muted" />
        <Stat label="Hatalı" value={t.failed} tone="red" />
      </div>

      {/* Kuyruk kartları */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(ov?.queues ?? []).map((q) => {
          const c = q.counts;
          const failed = c.failed ?? 0, active = c.active ?? 0;
          const dot = q.paused ? "bg-muted-foreground" : failed > 0 ? "bg-destructive" : active > 0 ? "bg-amber-500" : "bg-emerald-500";
          return (
            <Card key={q.key}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="flex items-center gap-2 text-sm"><span className={`size-2.5 rounded-full ${dot}`} /> {q.label}</CardTitle>
                {q.paused && <Badge variant="outline">durakladı</Badge>}
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div><div className="text-lg font-bold tabular-nums text-sky-600">{c.waiting ?? 0}</div><div className="text-muted-foreground">bekleyen</div></div>
                  <div><div className="text-lg font-bold tabular-nums text-amber-600">{c.active ?? 0}</div><div className="text-muted-foreground">aktif</div></div>
                  <div><div className={`text-lg font-bold tabular-nums ${failed > 0 ? "text-destructive" : "text-muted-foreground"}`}>{failed}</div><div className="text-muted-foreground">hatalı</div></div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>gecikmeli: {c.delayed ?? 0}</span><span>tamamlanan: {c.completed ?? 0}</span>
                </div>
                <div className="flex gap-2 border-t pt-2">
                  <Button variant="outline" size="sm" className="flex-1" disabled={busy === q.key} onClick={() => doPause(q.key, !q.paused)}>
                    {q.paused ? <><Play className="size-3.5" /> Devam</> : <><Pause className="size-3.5" /> Duraklat</>}
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1" disabled={busy === q.key || failed === 0} onClick={() => doRetry(q.key)}>
                    <RotateCcw className="size-3.5" /> Yeniden Dene
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Canlı işler: hangi müşterinin hangi işi, ne zaman kuyruğa girdi / ne zaman çalışacak */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ListTree className="size-4" /> Kuyruktaki İşler {jobs && <span className="text-sm font-normal text-muted-foreground">({jobs.length})</span>}</CardTitle></CardHeader>
        <CardContent>
          {!jobs ? <p className="text-sm text-muted-foreground">Yükleniyor…</p>
          : jobs.length === 0 ? <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Şu anda kuyrukta iş yok. Zamanı gelen işler burada belirir.</p>
          : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Durum</TableHead><TableHead>Kuyruk</TableHead><TableHead>Müşteri</TableHead><TableHead>İş</TableHead>
                  <TableHead>Tetik</TableHead><TableHead>Kuyruğa Girdi</TableHead><TableHead>Çalışma Zamanı</TableHead><TableHead>Deneme</TableHead><TableHead></TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {jobs.map((j) => {
                    const sb = STATE_BADGE[j.state] ?? { label: j.state, variant: "outline" as const };
                    return (
                      <TableRow key={`${j.queueKey}:${j.id}:${j.state}`}>
                        <TableCell><Badge variant={sb.variant}>{sb.label}</Badge>{j.failedReason && <div className="mt-0.5 max-w-[260px] truncate text-[11px] text-destructive" title={j.failedReason}>{j.failedReason}</div>}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">{j.queueLabel}</TableCell>
                        <TableCell className="text-sm">{j.tenantName ?? (j.tenantId ? j.tenantId.slice(0, 8) : "—")}</TableCell>
                        <TableCell className="max-w-[220px] truncate text-sm" title={j.subject}>{j.subject}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{j.trigger ? (TRIGGER_TR[j.trigger] ?? j.trigger) : "—"}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{ago(j.enqueuedAt)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{j.state === "delayed" ? <span className="font-medium text-sky-600">{inMin(j.runAt)}</span> : j.state === "active" ? <span className="text-amber-600">{ago(j.processedOn)} başladı</span> : "—"}</TableCell>
                        <TableCell className="text-xs tabular-nums">{j.attemptsMade}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {j.state === "failed" && <Button variant="ghost" size="icon" className="size-7" title="Yeniden dene" onClick={() => doJob(j.queueKey, j.id, "retry")}><RotateCcw className="size-3.5" /></Button>}
                            {j.state === "delayed" && <Button variant="ghost" size="icon" className="size-7" title="Şimdi çalıştır" onClick={() => doJob(j.queueKey, j.id, "promote")}><ArrowUpToLine className="size-3.5" /></Button>}
                            {j.state === "active"
                              ? <Button variant="ghost" size="icon" className="size-7 text-destructive hover:bg-destructive/10" title="Zorla iptal et (takılan işi durdur)" onClick={() => doForceCancel(j.queueKey, j.id)}><Ban className="size-3.5" /></Button>
                              : <Button variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-destructive" title="Sil" onClick={() => doJob(j.queueKey, j.id, "remove")}><Trash2 className="size-3.5" /></Button>}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Zamanlı işler özeti */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="size-4" /> Aktif Zamanlı İşler</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Feed" value={sched.feeds} tone="blue" />
            <Stat label="Rakip Scrape" value={sched.scrape} tone="blue" />
            <Stat label="Blog Planı" value={sched.blog} tone="blue" />
            <Stat label="AI Görünürlük" value={sched.visibility} tone="blue" />
          </div>
        </CardContent>
      </Card>

      {/* İçerik planları */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><FileClock className="size-4" /> İçerik Planları ({plans.length})</CardTitle></CardHeader>
        <CardContent>
          {plans.length === 0 ? <p className="text-sm text-muted-foreground">Hiç içerik planı yok.</p> : (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead>Müşteri</TableHead><TableHead>Plan</TableHead><TableHead>Konu</TableHead><TableHead>Zamanlama</TableHead><TableHead>Hedef</TableHead><TableHead>Son Çalışma</TableHead><TableHead>Durum</TableHead></TableRow></TableHeader>
                <TableBody>
                  {plans.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{p.tenantName ?? "—"}</TableCell>
                      <TableCell className="font-medium">{p.name}</TableCell>
                      <TableCell className="max-w-[200px] truncate text-muted-foreground">{p.topic || "—"}</TableCell>
                      <TableCell>{p.scheduleActive && p.cron !== "manual" ? <Badge variant="secondary" className="font-mono text-[11px]">{p.cron}</Badge> : <span className="text-xs text-muted-foreground">manuel</span>}</TableCell>
                      <TableCell><Badge variant={p.targetStatus === "publish" ? "success" : "outline"}>{p.targetStatus === "publish" ? "Yayınla" : "Taslak"}</Badge></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.lastRunAt ? new Date(p.lastRunAt).toLocaleString("tr-TR") : "—"}</TableCell>
                      <TableCell>{p.lastError ? <Badge variant="destructive" title={p.lastError}>Hata</Badge> : p.scheduleActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="outline">Pasif</Badge>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
