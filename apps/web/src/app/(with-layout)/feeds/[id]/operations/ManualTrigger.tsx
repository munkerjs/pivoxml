"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Play, Loader2, CheckCircle2, XCircle, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { enqueueRun, getRunStatus, cancelRun, type RunStatus } from "./actions";

export function ManualTrigger({ feedId, locked }: { feedId: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [st, setSt] = useState<RunStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** "Kuyrukta bekliyor" bilgisi — HATA DEĞİL (err'e yazılırsa modal "Başarısız" gösterir). */
  const [queuedNote, setQueuedNote] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } setRunning(false); };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const start = async () => {
    // Zaten çalışıyorsa buton popup'ı tekrar açar (yeni iş başlatmaz).
    if (running) { setOpen(true); return; }
    setOpen(true); setRunning(true); setErr(null); setQueuedNote(null); setSt(null); setCanceling(false);
    // Kendi run'ımızı KİMLİKLE ayırt ederiz: tetiklemeden önceki son run'ın id'sini not al.
    // (Eskiden sunucudaki startedAt ile tarayıcının Date.now()'ı karşılaştırılıyordu; iki farklı
    //  saat olduğu için kendi run'ımız "eski" sanılıp tamamlanma hiç gösterilmiyordu.)
    const prevRunId = (await getRunStatus(feedId))?.id ?? null;
    const res = await enqueueRun(feedId);
    if (!res.ok) { setErr(res.error ?? "Hata"); setRunning(false); return; }
    let waitTicks = 0; // YALNIZ kendi run'ımız görünene kadar sayar
    timer.current = setInterval(async () => {
      const s = await getRunStatus(feedId);
      // Hâlâ önceki run'ı görüyorsak bizimki kuyrukta sıra bekliyor demektir.
      if (!s || s.id === prevRunId) {
        waitTicks++;
        // Kuyrukta beklemek HATA DEĞİLDİR (worker hesap başına aynı anda 1 feed işler; başka bir
        // feed sürüyorsa sıra bekleriz). Eskiden setErr çağrılıp modal "Başarısız" gösteriyor ve
        // yoklama tamamen duruyordu → başlayınca görülemiyordu. Artık bilgilendirip BEKLEMEYE DEVAM.
        if (waitTicks === 40) setQueuedNote("Kuyrukta sıra bekliyor — bu hesapta şu an başka bir feed işleniyor olabilir. Sırası gelince burada otomatik görünecek. Pencereyi kapatsanız da senkron arka planda çalışır.");
        if (waitTicks > 600) { // ~15 dk
          stopPolling(); setQueuedNote(null);
          const m = "Senkron 15 dakikadır başlamadı. Arka planda hâlâ sırada olabilir; Loglar'dan takip edebilirsiniz.";
          setErr(m); toast.message(m);
        }
        return;
      }
      setQueuedNote(null);
      setSt(s);
      const terminal = s.status === "success" || s.status === "error" || s.status === "canceled";
      if (terminal) {
        stopPolling();
        if (s.status === "success") toast.success(`Senkron tamamlandı — ${s.inserted} eklendi, ${s.updated} güncellendi, ${s.skipped} atlandı`);
        else if (s.status === "error") { setErr(s.errorMessage ?? "Hata"); toast.error(s.errorMessage ?? "Senkron başarısız"); }
        else toast.info("Senkron iptal edildi");
      }
    }, 1500);
  };

  const onCancel = async () => {
    setCanceling(true);
    await cancelRun(feedId);
    // poll, "canceled"/error olana kadar devam eder.
  };

  const status = st?.status;
  const done = status === "success";
  const failed = status === "error" || !!err;
  const canceled = status === "canceled";
  const active = running && !done && !failed && !canceled;

  return (
    <>
      <Button disabled={locked} onClick={start}>
        {running ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
        {running ? "Çalışıyor…" : "Manuel Tetikle"}
      </Button>
      {locked && <p className="mt-2 text-sm text-muted-foreground">Bu özellik paketinizde bulunmuyor.</p>}

      <Modal open={open} onClose={() => setOpen(false)} title="XML Okunuyor">
        <div className="space-y-5">
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            {active && <Loader2 className="size-10 animate-spin text-primary" />}
            {done && <CheckCircle2 className="size-10 text-emerald-500" />}
            {failed && <XCircle className="size-10 text-destructive" />}
            {canceled && <Ban className="size-10 text-muted-foreground" />}
            <div className="text-sm font-medium">
              {done ? "Tamamlandı" : failed ? "Başarısız" : canceled ? "İptal edildi" : (status === "running" ? "Ürünler okunuyor…" : queuedNote ? "Kuyrukta bekliyor…" : "Başlatılıyor…")}
            </div>
            {active && <p className="text-2xl font-bold tabular-nums">{st?.processed ?? 0} <span className="text-sm font-normal text-muted-foreground">ürün işlendi</span></p>}
            {active && (st?.lastName || st?.lastRef) && (
              <div className="flex max-w-full items-center gap-2 rounded-md border bg-muted/30 px-2 py-1 text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {st?.lastImage ? <img src={st.lastImage} alt="" className="size-8 shrink-0 rounded object-cover" /> : <div className="size-8 shrink-0 rounded bg-muted" />}
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium">{st?.lastName || st?.lastRef}</p>
                  {st?.lastName && st?.lastRef && <p className="truncate font-mono text-[10px] text-muted-foreground">{st.lastRef}</p>}
                </div>
              </div>
            )}
          </div>

          {active && (() => {
            const total = st?.estimatedTotal ?? 0;
            // Yüzde tahmini son başarılı senkronun ürün sayısına göre (feed'ler tutarlı sayıda taşır).
            // Geçmiş yoksa (ilk senkron) indeterminate bar + canlı sayaç gösteririz.
            const pct = total > 0 && st ? Math.min(99, Math.round((st.processed / total) * 100)) : null;
            return (
              <div className="space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  {pct != null
                    ? <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
                    : <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />}
                </div>
                {pct != null && (
                  <p className="text-center text-xs text-muted-foreground tabular-nums">
                    %{pct} · {st!.processed.toLocaleString("tr-TR")} / ~{total.toLocaleString("tr-TR")} ürün
                  </p>
                )}
              </div>
            );
          })()}

          {queuedNote && !failed && (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">{queuedNote}</p>
          )}
          {failed && err && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}

          {(done || canceled) && st && (
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Stat label="İşlenen" value={st.processed} />
              <Stat label="Eklenen" value={st.inserted} />
              <Stat label="Güncellenen" value={st.updated} />
              <Stat label="Atlanan" value={st.skipped} />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {(done || canceled) && <Link href={`/feeds/${feedId}/logs`} className="text-sm text-primary hover:underline">Senkron Geçmişi →</Link>}
            <div className="ml-auto flex gap-2">
              {active && <Button variant="outline" size="sm" disabled={canceling} onClick={onCancel}><Ban className="size-4" /> {canceling ? "İptal ediliyor…" : "İptal Et"}</Button>}
              <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Kapat</Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-md border bg-muted/30 px-2 py-1.5 text-center"><div className="text-xs text-muted-foreground">{label}</div><div className="font-semibold tabular-nums">{value ?? "—"}</div></div>;
}
