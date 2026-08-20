"use client";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, CheckCircle2, AlertTriangle, XCircle, Ban } from "lucide-react";
import { getBulkPublishProgress, cancelBulkPublish } from "./bulkPublishActions";
import type { BulkPublishProgress } from "@/lib/bulkPublish/progress";

/** Kanal başına arka-plan toplu yayın ilerlemesini 2sn'de bir yoklayıp gösterir (hazırlık + yayın fazı +
 *  iptal). Aktif iş bittiğinde yoklamayı durdurur. `nonce` değişince (yeni iş başlatıldı) yeniden yoklar. */
export function BulkPublishProgressPanel({ channelId, nonce = 0 }: { channelId: string; nonce?: number }) {
  const [p, setP] = useState<BulkPublishProgress | null>(null);
  const [canceling, setCanceling] = useState(false);

  useEffect(() => {
    if (!channelId) { setP(null); return; }
    setCanceling(false);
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
  const running = p.state === "running" || p.state === "queued";
  const isPrep = running && p.phase === "prep";
  const prepPct = (p.prepTotal ?? 0) > 0 ? Math.min(100, Math.round(((p.prepDone ?? 0) / (p.prepTotal ?? 1)) * 100)) : 0;
  const pubPct = p.total > 0 ? Math.min(100, Math.round((p.processed / p.total) * 100)) : 0;
  const pct = isPrep ? prepPct : pubPct;

  const onCancel = async () => {
    if (!window.confirm("Toplu yayın iptal edilsin mi? Şu ana kadar açılanlar sitede kalır; kalan ürünler yayınlanmaz.")) return;
    setCanceling(true);
    try { await cancelBulkPublish(channelId); toast.success("İptal isteği gönderildi — birkaç saniye içinde duracak."); }
    catch { toast.error("İptal edilemedi."); setCanceling(false); }
  };

  const statusText = p.state === "done" ? "Tamamlandı" : p.state === "error" ? "Hata" : p.state === "canceled" ? "İptal edildi"
    : isPrep ? `Hazırlanıyor ${prepPct}%` : `${pubPct}%`;

  return (
    <div className="rounded-lg border bg-card p-3 text-sm">
      <div className="mb-1.5 flex items-center gap-2 font-medium">
        {p.state === "done" ? <CheckCircle2 className="size-4 text-emerald-600" />
          : p.state === "error" ? <AlertTriangle className="size-4 text-destructive" />
          : p.state === "canceled" ? <XCircle className="size-4 text-muted-foreground" />
          : <Loader2 className="size-4 animate-spin text-primary" />}
        Toplu Yayın Durumu
        <span className="ml-auto text-xs font-normal text-muted-foreground">{statusText}</span>
      </div>

      {p.state === "error" ? (
        <p className="text-xs text-destructive">{p.error || "Toplu yayın sırasında hata oluştu."}</p>
      ) : (
        <>
          {isPrep ? (
            <>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary/70 transition-all" style={{ width: `${prepPct}%` }} />
              </div>
              <div className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                Kategori ve markalar açılıyor — <strong className="text-foreground">{(p.prepDone ?? 0).toLocaleString("tr")}</strong> / {(p.prepTotal ?? 0).toLocaleString("tr")} terim · sonra {p.total.toLocaleString("tr")} ürün yayınlanacak
              </div>
            </>
          ) : (
            <>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full transition-all ${p.state === "canceled" ? "bg-muted-foreground/40" : p.failed > 0 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${pubPct}%` }} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                <span><strong className="text-foreground">{p.published.toLocaleString("tr")}</strong> açıldı</span>
                {p.failed > 0 && <span className="text-amber-600 dark:text-amber-400"><strong>{p.failed.toLocaleString("tr")}</strong> başarısız</span>}
                <span>{p.processed.toLocaleString("tr")} / {p.total.toLocaleString("tr")}</span>
                {(p.createdCats > 0 || p.createdBrands > 0) && <span>{p.createdCats} kategori · {p.createdBrands} marka açıldı</span>}
              </div>
            </>
          )}

          {running && (
            <button type="button" onClick={onCancel} disabled={canceling}
              className="mt-2 inline-flex items-center gap-1 rounded border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-50">
              {canceling ? <Loader2 className="size-3.5 animate-spin" /> : <Ban className="size-3.5" />} {canceling ? "İptal ediliyor…" : "İptal et"}
            </button>
          )}
          {p.state === "canceled" && <p className="mt-1 text-xs text-muted-foreground">İptal edildi — {p.published.toLocaleString("tr")} ürün açılmıştı, kalanı yayınlanmadı.</p>}

          {(p.state === "done" || p.state === "canceled") && p.failures.length > 0 && (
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
