"use client";
import React from "react";
import { toast } from "sonner";
import { RefreshCw, Loader2, Percent, CheckCircle2, XCircle, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion } from "@/components/ui/Accordion";
import { getFeedPublishedIds, resyncFeedPublishedBatch, convertAdoptedToPercent } from "./actions";

const RESYNC_BATCH = 25;

type ResyncState = { total: number; done: number; updated: number; failed: number; running: boolean };

/** Yayındaki ürünleri kanallara elle yeniden gönderir; parça parça çalışıp canlı ilerleme (%/sayaç) gösterir. */
export function FeedResyncButton({ feedId, publishedCount }: { feedId: string; publishedCount: number }) {
  const [st, setSt] = React.useState<ResyncState | null>(null);
  const cancelRef = React.useRef(false);
  const busy = st?.running ?? false;

  const run = async () => {
    cancelRef.current = false;
    const listed = await getFeedPublishedIds(feedId);
    if (!listed.ok || !listed.ids) { toast.error(listed.error ?? "Ürün listesi alınamadı"); return; }
    const ids = listed.ids;
    if (ids.length === 0) { toast.info("Bu feed'de yayında ürün yok."); return; }

    let done = 0, updated = 0, failed = 0;
    const total = ids.length;
    setSt({ total, done, updated, failed, running: true });
    for (let i = 0; i < ids.length; i += RESYNC_BATCH) {
      if (cancelRef.current) break;
      const chunk = ids.slice(i, i + RESYNC_BATCH);
      try {
        const r = await resyncFeedPublishedBatch(chunk);
        updated += r.updated ?? 0;
        failed += r.failed ?? (r.ok ? 0 : chunk.length);
      } catch { failed += chunk.length; }
      done += chunk.length;
      setSt({ total, done, updated, failed, running: true });
    }
    const stopped = cancelRef.current;
    setSt({ total, done, updated, failed, running: false });
    if (stopped) toast.info(`Durduruldu — ${done}/${total} işlendi · ${updated} güncellendi`);
    else toast.success(`Senkron tamam — ${total} ürün · ${updated} güncellendi${failed ? ` · ${failed} hata` : ""}`);
  };

  const stop = () => { cancelRef.current = true; };

  const pct = st && st.total ? Math.round((st.done / st.total) * 100) : 0;
  const remaining = st ? st.total - st.done : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={busy || publishedCount === 0} onClick={run}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yayındakileri Senkronla ({publishedCount})
        </Button>
        {busy && (
          <Button variant="ghost" size="sm" onClick={stop}>
            <Square className="size-4" /> Durdur
          </Button>
        )}
      </div>

      {st && (
        <Accordion
          defaultOpen="resync"
          items={[{
            key: "resync",
            icon: busy
              ? <Loader2 className="size-4 animate-spin text-primary" />
              : st.failed > 0 ? <XCircle className="size-4 text-destructive" /> : <CheckCircle2 className="size-4 text-emerald-600" />,
            title: (
              <span>
                Site senkronu — <span className="tabular-nums font-semibold">%{pct}</span>
                <span className="text-muted-foreground"> · {st.done.toLocaleString("tr-TR")}/{st.total.toLocaleString("tr-TR")} ürün</span>
                {busy ? "" : <span className="text-muted-foreground"> · {st.failed > 0 ? "tamamlandı (hatalı)" : "tamamlandı"}</span>}
              </span>
            ),
            content: (
              <div className="space-y-3">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${st.failed > 0 && !busy ? "bg-amber-500" : "bg-primary"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <Stat label="İşlenen" value={`${st.done.toLocaleString("tr-TR")} / ${st.total.toLocaleString("tr-TR")}`} />
                  <Stat label="Kalan" value={remaining.toLocaleString("tr-TR")} />
                  <Stat label="Güncellenen" value={st.updated.toLocaleString("tr-TR")} tone="ok" />
                  <Stat label="Hata" value={st.failed.toLocaleString("tr-TR")} tone={st.failed > 0 ? "err" : undefined} />
                </div>
                <p className="text-xs text-muted-foreground">
                  Değişsin değişmesin tüm yayındaki ürünler kanallara yeniden gönderiliyor. Sayfayı kapatırsan işlem durur.
                </p>
              </div>
            ),
          }]}
        />
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "err" }) {
  return (
    <div className="rounded-md border bg-background px-2.5 py-1.5">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`tabular-nums font-semibold ${tone === "ok" ? "text-emerald-600" : tone === "err" ? "text-destructive" : "text-foreground"}`}>{value}</div>
    </div>
  );
}

/** Devralınan (Sabit Tutar + değer 0 = maliyet fiyatlı) ürünleri yüzde marja çevirir + feed marjını uygular. */
export function FeedConvertAdoptedButton({ feedId }: { feedId: string }) {
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    if (!window.confirm("Bu feed'in maliyet fiyatına devralınmış (Sabit Tutar, değer 0) ürünlerini YÜZDE marja çevirip feed varsayılan marjını uygulamak istiyor musunuz? Fiyatı özel olarak korunan sabit ürünlere dokunulmaz. Bu işlem satış fiyatlarını değiştirir.")) return;
    setBusy(true);
    const r = await convertAdoptedToPercent(feedId);
    setBusy(false);
    if (r.ok) toast.success(`${r.count ?? 0} devralınan ürün yüzde marja çevrildi + marj uygulandı.`);
    else toast.error(r.error ?? "İşlem başarısız");
  };
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={run}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Percent className="size-4" />} Devralınanları Yüzde Marja Çevir
    </Button>
  );
}
