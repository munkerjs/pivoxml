"use client";
import React, { useEffect, useState } from "react";
import { Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { getBulkPublishProgress } from "./bulkPublishActions";
import type { BulkPublishProgress } from "@/lib/bulkPublish/progress";

/** Kanal başına arka-plan toplu yayın ilerlemesini 2sn'de bir yoklayıp gösterir. Aktif iş bittiğinde
 *  yoklamayı durdurur. `nonce` değişince (yeni iş başlatıldı) yeniden yoklamaya başlar. */
export function BulkPublishProgressPanel({ channelId, nonce = 0 }: { channelId: string; nonce?: number }) {
  const [p, setP] = useState<BulkPublishProgress | null>(null);

  useEffect(() => {
    if (!channelId) { setP(null); return; }
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const prog = await getBulkPublishProgress(channelId).catch(() => null);
      if (stop) return;
      setP(prog);
      if (prog && (prog.state === "running" || prog.state === "queued")) timer = setTimeout(tick, 2000);
    };
    tick();
    return () => { stop = true; if (timer) clearTimeout(timer); };
  }, [channelId, nonce]);

  if (!p) return null;
  const pct = p.total > 0 ? Math.min(100, Math.round((p.processed / p.total) * 100)) : 0;
  const running = p.state === "running" || p.state === "queued";

  return (
    <div className="rounded-lg border bg-card p-3 text-sm">
      <div className="mb-1.5 flex items-center gap-2 font-medium">
        {p.state === "done" ? <CheckCircle2 className="size-4 text-emerald-600" />
          : p.state === "error" ? <AlertTriangle className="size-4 text-destructive" />
          : <Loader2 className="size-4 animate-spin text-primary" />}
        Toplu Yayın Durumu
        <span className="ml-auto text-xs font-normal text-muted-foreground">
          {p.state === "done" ? "Tamamlandı" : p.state === "error" ? "Hata" : running ? `${pct}%` : ""}
        </span>
      </div>

      {p.state === "error" ? (
        <p className="text-xs text-destructive">{p.error || "Toplu yayın sırasında hata oluştu."}</p>
      ) : (
        <>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className={`h-full rounded-full transition-all ${p.failed > 0 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
            <span><strong className="text-foreground">{p.published.toLocaleString("tr")}</strong> açıldı</span>
            {p.failed > 0 && <span className="text-amber-600 dark:text-amber-400"><strong>{p.failed.toLocaleString("tr")}</strong> başarısız</span>}
            <span>{p.processed.toLocaleString("tr")} / {p.total.toLocaleString("tr")}</span>
            {(p.createdCats > 0 || p.createdBrands > 0) && <span>{p.createdCats} kategori · {p.createdBrands} marka açıldı</span>}
          </div>
          {p.state === "done" && p.failures.length > 0 && (
            <details className="mt-1.5">
              <summary className="cursor-pointer text-xs text-amber-600 dark:text-amber-400">{p.failed} başarısız — sebepler</summary>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto text-xs text-muted-foreground">
                {p.failures.slice(0, 50).map((f, i) => <li key={i}>• {f.reason}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
