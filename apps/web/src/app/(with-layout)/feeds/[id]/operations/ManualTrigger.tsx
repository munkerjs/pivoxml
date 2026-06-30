"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { enqueueRun, getRunStatus, type RunStatus } from "./actions";

export function ManualTrigger({ feedId, locked }: { feedId: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [st, setSt] = useState<RunStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } setRunning(false); };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    setOpen(true); setRunning(true); setErr(null); setSt(null);
    const res = await enqueueRun(feedId);
    if (!res.ok) { setErr(res.error ?? "Hata"); setRunning(false); return; }
    const startedAtEnqueue = Date.now();
    timer.current = setInterval(async () => {
      const s = await getRunStatus(feedId);
      // Yeni run henüz oluşmadıysa (kuyrukta beklerken) eski başarılı run'ı "tamam" sanmayalım.
      if (s && s.startedAt && new Date(s.startedAt).getTime() < startedAtEnqueue - 5000) { return; }
      setSt(s);
      if (s && (s.status === "success" || s.status === "error")) {
        if (s.status === "error") setErr(s.errorMessage ?? "Hata");
        stop();
      }
    }, 1500);
  };

  const done = st?.status === "success";

  return (
    <>
      <Button disabled={locked} onClick={start}><Play className="size-4" /> Manuel Tetikle</Button>
      {locked && <p className="mt-2 text-sm text-muted-foreground">Bu özellik paketinizde bulunmuyor.</p>}
      <Modal open={open} onClose={() => { if (!running) setOpen(false); }} title="XML Okunuyor">
        <div className="space-y-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-secondary">
            <div className={done ? "h-full bg-primary" : "h-full w-1/3 animate-pulse bg-primary"} style={done ? { width: "100%" } : undefined} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">İşlenen: {st?.processed ?? 0}</span>
            <span className="font-medium">{st?.status === "running" ? "okunuyor…" : (st?.status ?? (running ? "kuyrukta…" : ""))}</span>
          </div>
          {st?.lastRef && <p className="truncate text-sm">Okunan: <span className="font-mono">{st.lastRef}</span></p>}
          {err && <p className="text-sm text-destructive">{err}</p>}
          {done && st && (
            <div className="rounded-md border p-3 text-sm">
              <p className="mb-1 font-medium">Tamamlandı</p>
              <ul className="space-y-0.5 text-muted-foreground">
                <li>İşlenen: {st.processed}</li>
                <li>Eklenen: {st.inserted}</li>
                <li>Güncellenen: {st.updated}</li>
                <li>Atlanan: {st.skipped}</li>
              </ul>
              <Link href={`/feeds/${feedId}/logs`} className="mt-2 inline-block text-primary hover:underline">Logları gör →</Link>
            </div>
          )}
          <div className="flex justify-end"><Button variant="outline" disabled={running} onClick={() => setOpen(false)}>Kapat</Button></div>
        </div>
      </Modal>
    </>
  );
}
