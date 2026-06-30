"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";

interface Summary { total: number; inserted: number; updated: number; skipped: number }

export function ManualTrigger({ feedId, locked }: { feedId: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pct = total > 0 ? Math.round((index / total) * 100) : 0;

  const start = async () => {
    setOpen(true); setRunning(true); setSummary(null); setErr(null); setIndex(0); setTotal(0); setCurrent("");
    try {
      const res = await fetch(`/feeds/${feedId}/run`, { method: "POST" });
      if (!res.ok || !res.body) { setErr(res.status === 403 ? "Paketinizde bu özellik yok." : `Hata: ${res.status}`); setRunning(false); return; }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as
            | { type: "progress"; index: number; total: number; currentRef: string }
            | { type: "done"; summary: Summary }
            | { type: "error"; message: string };
          if (ev.type === "progress") { setIndex(ev.index); setTotal(ev.total); setCurrent(ev.currentRef); }
          else if (ev.type === "done") setSummary(ev.summary);
          else if (ev.type === "error") setErr(ev.message);
        }
      }
    } catch (e) { setErr((e as Error).message); }
    finally { setRunning(false); }
  };

  return (
    <>
      <Button disabled={locked} onClick={start}><Play className="size-4" /> Manuel Tetikle</Button>
      {locked && <p className="mt-2 text-sm text-muted-foreground">Bu özellik paketinizde bulunmuyor.</p>}

      <Modal open={open} onClose={() => { if (!running) setOpen(false); }} title="XML Okunuyor">
        <div className="space-y-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-secondary">
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{total ? `${index} / ${total}` : (running ? "Başlatılıyor…" : "")}</span>
            <span className="font-medium">%{pct}</span>
          </div>
          {current && <p className="truncate text-sm">Okunan: <span className="font-mono">{current}</span></p>}

          {err && <p className="text-sm text-destructive">{err}</p>}
          {summary && (
            <div className="rounded-md border p-3 text-sm">
              <p className="mb-1 font-medium">Tamamlandı</p>
              <ul className="space-y-0.5 text-muted-foreground">
                <li>Okunan: {summary.total}</li>
                <li>Eklenen: {summary.inserted}</li>
                <li>Güncellenen: {summary.updated}</li>
                <li>Atlanan: {summary.skipped}</li>
              </ul>
              <Link href={`/feeds/${feedId}/logs`} className="mt-2 inline-block text-primary hover:underline">Logları gör →</Link>
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="outline" disabled={running} onClick={() => setOpen(false)}>Kapat</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
