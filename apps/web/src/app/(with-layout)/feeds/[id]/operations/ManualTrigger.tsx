"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Play, Loader2, Ban, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enqueueRun, getRunStatus, cancelRun, type RunStatus } from "./actions";

type Outcome = "success" | "error" | "canceled";

export function ManualTrigger({ feedId, locked }: { feedId: string; locked: boolean }) {
  const [active, setActive] = useState(false);
  const [st, setSt] = useState<RunStatus | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [last, setLast] = useState<{ outcome: Outcome; st: RunStatus } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };
  useEffect(() => () => stop(), []);

  const start = async () => {
    if (active) return;
    setLast(null); setCanceling(false); setSt(null); setActive(true);
    const res = await enqueueRun(feedId);
    if (!res.ok) { setActive(false); toast.error(res.error ?? "Senkron başlatılamadı"); return; }
    toast.success("Senkronizasyon başlatıldı — arka planda çalışıyor");
    const enqueuedAt = Date.now();
    timer.current = setInterval(async () => {
      const s = await getRunStatus(feedId);
      // Bu tetiklemeden önce başlamış eski bir run'ı sayma
      if (s && s.startedAt && new Date(s.startedAt).getTime() < enqueuedAt - 5000) return;
      setSt(s);
      if (s && (s.status === "success" || s.status === "error" || s.status === "canceled")) {
        stop(); setActive(false); setLast({ outcome: s.status as Outcome, st: s });
        if (s.status === "success") toast.success(`Tamamlandı — ${s.inserted} eklendi, ${s.updated} güncellendi, ${s.skipped} atlandı`);
        else if (s.status === "error") toast.error(s.errorMessage ?? "Senkron başarısız");
        else toast.info("Senkron iptal edildi");
      }
    }, 1500);
  };

  const onCancel = async () => {
    setCanceling(true);
    await cancelRun(feedId);
    toast.info("İptal isteği gönderildi — mevcut parti bitince duracak");
  };

  const runningNow = active && st?.status === "running";

  return (
    <div className="space-y-3">
      <Button disabled={locked || active} onClick={start}>
        {active ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
        {active ? "Çalışıyor…" : "Manuel Tetikle"}
      </Button>
      {locked && <p className="text-sm text-muted-foreground">Bu özellik paketinizde bulunmuyor.</p>}

      {active && (
        <div className="flex items-center gap-3 rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
          <div className="min-w-0 flex-1">
            <span className="font-medium">{runningNow ? "Ürünler okunuyor…" : "Başlatılıyor…"}</span>
            {runningNow && <span className="ml-2 tabular-nums text-muted-foreground">{st?.processed ?? 0} ürün işlendi</span>}
            {runningNow && st?.lastRef && <span className="ml-2 truncate font-mono text-xs text-muted-foreground">· {st.lastRef}</span>}
          </div>
          <Button variant="outline" size="sm" disabled={canceling} onClick={onCancel} className="shrink-0">
            <Ban className="size-4" /> {canceling ? "İptal ediliyor…" : "İptal Et"}
          </Button>
        </div>
      )}

      {!active && last && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-muted/30 px-3 py-2 text-sm">
          {last.outcome === "success" && <CheckCircle2 className="size-4 text-emerald-500" />}
          {last.outcome === "error" && <XCircle className="size-4 text-destructive" />}
          {last.outcome === "canceled" && <Ban className="size-4 text-muted-foreground" />}
          <span className="font-medium">
            {last.outcome === "success" ? "Son senkron tamamlandı" : last.outcome === "error" ? "Son senkron başarısız" : "Son senkron iptal edildi"}
          </span>
          {last.outcome !== "error" && (
            <span className="tabular-nums text-muted-foreground">
              {last.st.processed} işlendi · {last.st.inserted} eklendi · {last.st.updated} güncellendi · {last.st.skipped} atlandı
            </span>
          )}
          <Link href={`/feeds/${feedId}/logs`} className="ml-auto text-primary hover:underline">Senkron Geçmişi →</Link>
        </div>
      )}
    </div>
  );
}
