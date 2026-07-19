"use client";
// Site detayı > "Güncelleme Sırası": "Tüm Yayınları Yeniden Gönder" işinin CANLI ilerlemesi.
// Kaynak: Redis (worker runManualSync yazar) → getForceSyncProgress ile ~1.5 sn'de bir çekilir.
import React from "react";
import { Loader2, CheckCircle2, RefreshCw, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getForceSyncProgress } from "./actions";
import type { ForceSyncProgress } from "@/lib/manualSync/progress";

const fmt = (n: number) => n.toLocaleString("tr-TR");

export function ForceSyncProgressPanel({ channelId }: { channelId: string }) {
  const [p, setP] = React.useState<ForceSyncProgress | null>(null);
  React.useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = await getForceSyncProgress(channelId).catch(() => null);
      if (stop) return;
      setP(r);
      // Koşarken sık, bitince/yokken seyrek yokla (yeni koşuyu yine de yakalar).
      const active = r && (r.state === "running" || r.state === "queued");
      timer = setTimeout(tick, active ? 1500 : 8000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [channelId]);

  if (!p) return null;

  const running = p.state === "running";
  const queued = p.state === "queued";
  const done = p.state === "done";
  const errored = p.state === "error";
  const pct = p.total > 0 ? Math.min(100, Math.round((p.processed / p.total) * 100)) : (done ? 100 : 0);
  const elapsed = Math.max(0, Math.round(((p.finishedAt ?? Date.now()) - p.startedAt) / 1000));
  const elapsedStr = elapsed >= 60 ? `${Math.floor(elapsed / 60)} dk ${elapsed % 60} sn` : `${elapsed} sn`;

  return (
    <div className={`rounded-lg border p-4 ${errored ? "border-destructive/40 bg-destructive/5" : done ? (p.failed > 0 ? "border-amber-500/40 bg-amber-500/5" : "border-emerald-500/40 bg-emerald-500/5") : "border-sky-500/40 bg-sky-500/5"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {queued && <><Loader2 className="size-4 animate-spin text-sky-600" /> Toplu Yeniden Gönderim — sıraya alındı</>}
          {running && <><RefreshCw className="size-4 animate-spin text-sky-600" /> Toplu Yeniden Gönderim — çalışıyor</>}
          {done && (p.failed > 0
            ? <><AlertTriangle className="size-4 text-amber-600" /> Tamamlandı ({fmt(p.failed)} hata)</>
            : <><CheckCircle2 className="size-4 text-emerald-600" /> Tamamlandı</>)}
          {errored && <><AlertTriangle className="size-4 text-destructive" /> Toplu Yeniden Gönderim — hata ile durdu</>}
        </div>
        {!errored && <span className="text-xs text-muted-foreground tabular-nums">{fmt(p.processed)} / {fmt(p.total)} ürün · {pct}% · {elapsedStr}</span>}
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-[width] duration-500 ${errored ? "bg-destructive" : done ? (p.failed > 0 ? "bg-amber-500" : "bg-emerald-500") : "bg-sky-500"} ${queued ? "animate-pulse" : ""}`}
          style={{ width: `${errored || queued ? 100 : pct}%` }} />
      </div>

      {!errored && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="tabular-nums">Gönderildi: {fmt(p.sent)}</Badge>
          <Badge variant="success" className="tabular-nums">Değişen: {fmt(p.changed)}</Badge>
          {p.failed > 0 && <Badge variant="destructive" className="tabular-nums">Hata: {fmt(p.failed)}</Badge>}
        </div>
      )}

      {(running || queued) && (
        <p className="mt-2 truncate text-xs text-muted-foreground">
          {p.current ? <>Şu an: <span className="font-medium text-foreground">{p.current}</span></> : "Ürünler işleniyor…"}
        </p>
      )}
      {done && (
        <p className="mt-2 text-xs text-muted-foreground">
          {fmt(p.sent)} ürün siteye yeniden gönderildi, {fmt(p.changed)} tanesinin değeri düzeltildi{p.failed > 0 ? `, ${fmt(p.failed)} hata (aralıklı yeniden denenir)` : ""}.
        </p>
      )}
      {errored && (
        <p className="mt-2 text-xs text-destructive">Başlatılırken bir hata oluştu. Lütfen tekrar &quot;Tüm Yayınları Yeniden Gönder&quot;e basın.</p>
      )}
    </div>
  );
}
