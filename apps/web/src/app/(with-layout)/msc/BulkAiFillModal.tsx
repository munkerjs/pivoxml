"use client";
// Toplu "AI ile doldur": seçili ürünlerin açıklama + SEO alanlarını üretip kaydeder, kilitler ve yayındaki sitelere gönderir.
// Daha önce AI ile doldurulmuş ürünler ayrı listelenir (tek tek ya da hepsi dahil edilir; tedarikçinin orijinal verisiyle yeniden yazılır).
// Varsayılan "yalnız ücretsiz modeller": kota dolunca ücretli modele geçmez, bekleyip kaldığı yerden devam eder.
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Boxes, Bot, CheckCircle2, Gift, Loader2, Pause, Play, Sparkles, XCircle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { bulkAiPreflight, type BulkAiPreflight } from "./bulkAiActions";
import { mscAiFill } from "./actions";

type ItemState = { state: "pending" | "busy" | "ok" | "error"; message?: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Ürün başına kabaca token (girdi ürün bilgisi + talimat, çıktı açıklama + meta): yalnız ücretli model tahmini için.
const EST_IN = 1800, EST_OUT = 1600;

export function BulkAiFillModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const [pre, setPre] = React.useState<BulkAiPreflight | null>(null);
  const [refill, setRefill] = React.useState<Set<string>>(new Set());
  const [freeOnly, setFreeOnly] = React.useState(true);
  const [useAnalysis, setUseAnalysis] = React.useState(false);
  const [phase, setPhase] = React.useState<"setup" | "running" | "done">("setup");
  const [st, setSt] = React.useState<Record<string, ItemState>>({});
  const [pausedUntil, setPausedUntil] = React.useState(0);
  const [now, setNow] = React.useState(Date.now());
  const cancelled = React.useRef(false);
  const pauseRef = React.useRef(0);
  const [userPaused, setUserPaused] = React.useState(false);
  const userPausedRef = React.useRef(false);
  React.useEffect(() => { bulkAiPreflight(ids).then(setPre).catch(() => setPre({ items: [], content: [], analysis: [], paidFallback: null })); }, [ids]);
  React.useEffect(() => { if (phase !== "running") return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [phase]);

  if (!pre) return <Modal open onClose={onClose} title="AI ile doldur" className="max-w-2xl"><div className="space-y-2"><div className="vt-skel h-24 rounded-lg" /><div className="vt-skel h-40 rounded-lg" /></div></Modal>;

  const filled = pre.items.filter((i) => i.aiFilledAt);
  const fresh = pre.items.filter((i) => !i.aiFilledAt);
  const targets = [...fresh, ...filled.filter((i) => refill.has(i.id))];
  const route = pre.content;
  const freeSteps = route.filter((s) => s.free);
  const usable = freeOnly ? freeSteps : [...route, ...(pre.paidFallback ? [{ ...pre.paidFallback, free: false }] : [])];
  const primary = usable[0];
  const perItemUsd = primary && !primary.free ? ((EST_IN * primary.inputUsd + EST_OUT * primary.outputUsd) / 1e6) * (useAnalysis ? 2 : 1) : 0;
  const done = Object.values(st).filter((s) => s.state === "ok").length;
  const failed = Object.values(st).filter((s) => s.state === "error").length;
  const total = targets.length;
  const mark = (id: string, s: ItemState) => setSt((x) => ({ ...x, [id]: s }));

  const start = async () => {
    if (!targets.length) { toast.error("Doldurulacak ürün seçilmedi."); return; }
    if (freeOnly && !freeSteps.length) { toast.error("Ücretsiz model yok — Entegrasyonlar > Ücretsiz Modeller'den bir sağlayıcı bağlayın ya da “yalnız ücretsiz”i kapatın."); return; }
    cancelled.current = false;
    setPhase("running");
    const refillIds = new Set(filled.map((i) => i.id));
    const queue = targets.map((t) => t.id);
    setSt(Object.fromEntries(queue.map((id) => [id, { state: "pending" as const }])));
    const worker = async () => {
      while (!cancelled.current && queue.length) {
        while (!cancelled.current && (Date.now() < pauseRef.current || userPausedRef.current)) await sleep(1000);
        if (cancelled.current) return;
        const id = queue.shift(); if (!id) return;
        mark(id, { state: "busy" });
        const r = await mscAiFill(id, useAnalysis, { persist: true, freeOnly, useSourceData: refillIds.has(id) }).catch((e: Error) => ({ ok: false, error: e.message, retryAfterMs: undefined, synced: 0 }));
        if (r.ok) { mark(id, { state: "ok", message: r.synced ? `${r.synced} sitede güncellendi` : "Kaydedildi" }); continue; }
        if (freeOnly && r.retryAfterMs != null) {
          // Ücretsiz kota dolu: ürünü sıranın başına al, kota açılana kadar bekle (ücretli modele geçme).
          queue.unshift(id); mark(id, { state: "pending", message: "Ücretsiz kota bekleniyor" });
          const until = Date.now() + Math.max(20_000, Math.min(r.retryAfterMs, 15 * 60_000));
          pauseRef.current = Math.max(pauseRef.current, until); setPausedUntil(pauseRef.current);
          if (r.retryAfterMs === 0) { cancelled.current = true; toast.error(r.error ?? "Ücretsiz model tanımlı değil."); }
          continue;
        }
        mark(id, { state: "error", message: r.error ?? "Üretilemedi" });
      }
    };
    await Promise.all([worker(), worker()]);
    setPhase("done");
    onDone();
  };
  const left = Math.max(0, pausedUntil - now);

  return (
    <Modal open onClose={() => { if (phase === "running" && !confirm("İşlem sürüyor. Kapatırsanız kalan ürünler doldurulmaz. Kapatılsın mı?")) return; cancelled.current = true; onClose(); }}
      title={<span className="flex items-center gap-1.5"><Sparkles className="size-4 text-[var(--brand)]" /> {pre.items.length.toLocaleString("tr-TR")} ürünü AI ile doldur</span>} className="max-w-2xl">
      {phase === "setup" ? (
        <div className="space-y-4">
          <section className="rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold"><Bot className="size-4" /> Kullanılacak model</h4>
              <Link href="/tools/ai?tab=free" target="_blank" className="text-xs text-[var(--link)] hover:underline">Sırayı yönet</Link>
            </div>
            <ol className="mt-2 space-y-1 text-sm">
              {usable.map((s, i) => (
                <li key={`${s.label}${i}`} className="flex items-center gap-2">
                  <span className={cn("grid size-5 place-items-center rounded-full text-[11px] font-bold", i === 0 ? "bg-[var(--cta)] text-[var(--cta-foreground)]" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  {s.free ? <span className="rounded-full bg-[var(--sev-success-soft)] px-2 text-[11px] font-semibold text-[var(--sev-success-fg)]">Ücretsiz</span>
                    : <span className="rounded-full bg-[var(--sev-warning-soft)] px-2 text-[11px] font-semibold text-[var(--sev-warning-fg)]">${s.inputUsd} / ${s.outputUsd} · 1M token</span>}
                </li>
              ))}
              {!usable.length && <li className="text-sm text-[var(--sev-critical)]">Kullanılabilir model yok.</li>}
            </ol>
            <label className="mt-3 flex items-start gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
              <Switch checked={freeOnly} onCheckedChange={setFreeOnly} />
              <span><b className="text-foreground">Yalnız ücretsiz modeller</b> — ücretsiz kota dolunca ücretli modele geçmez; bekleyip kaldığı yerden devam eder (ücret çıkmaz, büyük seçimde daha uzun sürer).
                {!freeOnly && pre.paidFallback && <span className="mt-1 block text-[var(--sev-warning-fg)]">Kapalıyken kota dolunca sırada {pre.paidFallback.label} kullanılır ve ücretlendirilir.</span>}</span>
            </label>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Tahmini maliyet ({total} ürün{useAnalysis ? ", analizli" : ""})</span>
              <b className={perItemUsd ? "text-[var(--sev-warning-fg)]" : "text-[var(--sev-success)]"}>{perItemUsd ? `≈ $${(perItemUsd * total).toFixed(2)}` : <span className="inline-flex items-center gap-1"><Gift className="size-3.5" /> Ücretsiz</span>}</b>
            </div>
          </section>

          <label className="flex items-start gap-2 text-sm">
            <Switch checked={useAnalysis} onCheckedChange={setUseAnalysis} />
            <span>Önce analiz ederek üret <span className="block text-xs text-muted-foreground">Pazar/anahtar kelime stratejisi çıkarır, içeriği ona göre yazar. Daha kaliteli; ürün başına iki istek, daha uzun sürer.</span></span>
          </label>

          {filled.length > 0 && (
            <section className="rounded-xl border">
              <header className="flex flex-wrap items-center gap-2 border-b bg-[var(--sev-warning-soft)] px-3 py-2 text-sm">
                <span className="font-semibold text-[var(--sev-warning-fg)]">{filled.length} ürün daha önce AI ile doldurulmuş</span>
                <span className="text-xs text-[var(--sev-warning-fg)]">Varsayılan olarak atlanır. Seçtiklerin tedarikçinin orijinal verisiyle yeniden yazılır.</span>
                <div className="ml-auto flex gap-1">
                  <Button size="sm" variant="outline" className="h-7" onClick={() => setRefill(new Set(filled.map((i) => i.id)))}>Hepsini dahil et</Button>
                  {refill.size > 0 && <Button size="sm" variant="ghost" className="h-7" onClick={() => setRefill(new Set())}>Hiçbiri</Button>}
                </div>
              </header>
              <ul className="max-h-48 divide-y overflow-y-auto">
                {filled.map((i) => (
                  <li key={i.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-muted/40">
                      <input type="checkbox" className="size-4" checked={refill.has(i.id)} onChange={() => setRefill((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} />
                      <Thumb src={i.image} />
                      <span className="min-w-0 flex-1 truncate">{i.name}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{new Date(i.aiFilledAt!).toLocaleDateString("tr-TR")}{!i.hasSource && " · orijinal veri yok"}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="text-xs text-muted-foreground">Her üründe kısa ve uzun açıklama, meta başlık, meta açıklama, anahtar kelimeler ve URL üretilir; karta kaydedilip bu alanlar kilitlenir (XML ezmez), ürün yayındaysa sitelere hemen gönderilir. İşlem süresince pencere açık kalmalı.</p>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" onClick={onClose}>Vazgeç</Button>
            <Button onClick={start} disabled={!total || !usable.length}><Sparkles className="size-4" /> {total.toLocaleString("tr-TR")} ürünü doldur</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="font-medium">{phase === "done" ? "Tamamlandı" : left > 0 ? "Ücretsiz kota dolu — bekleniyor" : userPaused ? "Duraklatıldı" : "AI ile dolduruluyor…"}</span>
              <span className="tabular-nums text-muted-foreground">{done + failed} / {total}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[var(--cta)] transition-all" style={{ width: `${total ? ((done + failed) / total) * 100 : 0}%` }} /></div>
            <div className="mt-1.5 flex flex-wrap gap-3 text-xs">
              <span className="text-[var(--sev-success)]">{done} başarılı</span>
              {failed > 0 && <span className="text-[var(--sev-critical)]">{failed} başarısız</span>}
              {left > 0 && phase === "running" && <span className="text-[var(--sev-warning-fg)]">Ücretsiz model kotası doldu; {Math.ceil(left / 1000)} sn sonra kaldığı yerden devam edecek (ücretli modele geçilmez).</span>}
            </div>
          </div>
          <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
            {targets.map((t) => {
              const s = st[t.id];
              return (
                <li key={t.id} className="flex items-center gap-2.5 px-3 py-1.5 text-sm">
                  {s?.state === "busy" ? <Loader2 className="size-4 shrink-0 animate-spin text-[var(--brand)]" /> : s?.state === "ok" ? <CheckCircle2 className="size-4 shrink-0 text-[var(--sev-success)]" /> : s?.state === "error" ? <XCircle className="size-4 shrink-0 text-[var(--sev-critical)]" /> : <span className="size-4 shrink-0 rounded-full border" />}
                  <Link href={`/msc/${t.id}`} target="_blank" className="min-w-0 flex-1 truncate hover:underline">{t.name}</Link>
                  {s?.message && <span className={cn("max-w-[45%] shrink-0 truncate text-[11px]", s.state === "error" ? "text-[var(--sev-critical)]" : "text-muted-foreground")} title={s.message}>{s.message}</span>}
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end gap-2 border-t pt-3">
            {phase === "running" && (
              <Button variant="outline" onClick={() => { userPausedRef.current = !userPausedRef.current; setUserPaused(userPausedRef.current); }}>
                {userPaused ? <><Play className="size-4" /> Devam et</> : <><Pause className="size-4" /> Duraklat</>}
              </Button>
            )}
            {phase === "running" ? <Button variant="ghost" onClick={() => { cancelled.current = true; }}>Durdur</Button> : <Button onClick={onClose}>Kapat</Button>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Thumb({ src }: { src: string | null }) {
  return src
    // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
    ? <img src={src} alt="" className="size-7 shrink-0 rounded border bg-white object-contain" loading="lazy" />
    : <span className="grid size-7 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-3.5 text-muted-foreground" /></span>;
}
