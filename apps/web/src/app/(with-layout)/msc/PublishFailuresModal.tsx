"use client";
// Toplu yayın sonrası: başarısız ürünler neden yayınlanamadı + tek tıkla çözüm (sitedeki ürünle eşleştir, tekrar dene, ürünü aç).
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, Boxes, CheckCircle2, ExternalLink, Link2, Loader2, RefreshCw, Wrench, XCircle } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { describePublishFailures, linkExistingBySku, repairWooLookupTables, type FailureRow } from "./publishFailureActions";

type RetryResult = { published: number; failed: number; failures?: { id: string; reason: string }[] };
type RowState = { state: "busy" | "ok" | "error"; message?: string };

export function PublishFailuresModal({ channelId, channelName, published, failures, onRetry, onClose, onChanged }: {
  channelId: string; channelName?: string; published: number; failures: { id: string; reason: string }[];
  /** Aynı yayın ayarlarıyla verilen ürünleri yeniden yayınlar (çağıran ekran sağlar). */
  onRetry: (ids: string[]) => Promise<RetryResult>;
  onClose: () => void; onChanged?: () => void;
}) {
  const [rows, setRows] = React.useState<FailureRow[] | null>(null);
  const [st, setSt] = React.useState<Record<string, RowState>>({});
  const [bulk, setBulk] = React.useState<string | null>(null);
  // Arama tablosu onarımı: WooCommerce tabloyu ARKA PLANDA parça parça kurar (büyük katalogda 5-15 dk). Onarım başlayınca
  // ilgili ürünler kendiliğinden aralıklarla yeniden denenir; aynı site için 30 dk içinde onarım tekrar tetiklenmez.
  const REPAIR_KEY = `velocity:lookup-repair:${channelId}`;
  const [repair, setRepair] = React.useState<{ state: "idle" | "busy" | "done" | "error"; message?: string }>(() => {
    try { const t = Number(localStorage.getItem(REPAIR_KEY) || 0); if (t && Date.now() - t < 30 * 60_000) return { state: "done" }; } catch { /* yoksay */ }
    return { state: "idle" };
  });
  const [auto, setAuto] = React.useState<{ attempt: number; nextAt: number; startedAt: number; busy: boolean; gaveUp?: boolean } | null>(null);
  const [now, setNow] = React.useState(Date.now());
  const runRepair = async () => {
    setRepair({ state: "busy" });
    const r = await repairWooLookupTables(channelId).catch((e: Error) => ({ ok: false, error: e.message, message: undefined }));
    setRepair(r.ok ? { state: "done" } : { state: "error", message: r.error });
    if (r.ok) {
      try { localStorage.setItem(REPAIR_KEY, String(Date.now())); } catch { /* yoksay */ }
      toast.success("Onarım başlatıldı — ürünler hazır olunca otomatik yayınlanacak.");
      setAuto({ attempt: 0, nextAt: Date.now() + 60_000, startedAt: Date.now(), busy: false });
    }
  };
  const changed = React.useRef(false);
  const [ghost, setGhost] = React.useState(false); // eşleştirmede SKU hiçbir üründe çıkmadı → arama tablosu sorunu
  React.useEffect(() => { describePublishFailures(channelId, failures).then(setRows).catch(() => setRows(failures.map((f) => ({ id: f.id, name: "Ürün", sku: null, image: null, reason: f.reason, warnings: [], kind: "other", title: "Yayınlanamadı", hint: "", fix: "retry", fixLabel: "Tekrar dene" })))); }, [channelId, failures]);

  const mark = (id: string, s: RowState) => setSt((x) => ({ ...x, [id]: s }));
  const linkOne = async (r: FailureRow) => {
    mark(r.id, { state: "busy" });
    const res = await linkExistingBySku(r.id, channelId).catch((e: Error) => ({ ok: false, error: e.message }));
    if (res.ok) {
      changed.current = true;
      const merged = "mergedInto" in res ? res.mergedInto : undefined;
      mark(r.id, { state: "ok", message: merged
        ? `Aynı ürünün manuel kartı (“${merged.name}”) sitede zaten yayındaydı → kartlar birleştirildi: XML tedarikçi kaynağı o karta bağlandı, kopya kart çöpe alındı. Fiyat ve stok artık XML'den gönderiliyor.`
        : "Sitedeki ürünle eşleştirildi; fiyat ve stok gönderildi." });
      return true;
    }
    mark(r.id, { state: "error", message: res.error });
    if ("ghost" in res && res.ghost) setGhost(true);
    return false;
  };
  const retry = async (list: FailureRow[]) => {
    list.forEach((r) => mark(r.id, { state: "busy" }));
    const res = await onRetry(list.map((r) => r.id)).catch((e: Error) => ({ published: 0, failed: list.length, failures: list.map((r) => ({ id: r.id, reason: e.message })) }));
    const failedIds = new Map((res.failures ?? []).map((f) => [f.id, f.reason]));
    for (const r of list) {
      if (failedIds.has(r.id)) mark(r.id, { state: "error", message: failedIds.get(r.id) });
      else { changed.current = true; mark(r.id, { state: "ok", message: "Yayınlandı." }); }
    }
    return res;
  };
  const stRef = React.useRef(st); stRef.current = st;
  const lookupPending = () => (rows ?? []).filter((r) => (r.kind === "lookup" || (r.kind === "duplicate_sku" && ghost)) && stRef.current[r.id]?.state !== "ok");
  // Daha önce (30 dk içinde) onarım başlatılmışsa pencere açılınca doğrudan otomatik denemeye geç.
  React.useEffect(() => {
    if (rows && repair.state === "done" && !auto && rows.some((r) => r.kind === "lookup")) setAuto({ attempt: 0, nextAt: Date.now() + 5_000, startedAt: Date.now(), busy: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  React.useEffect(() => {
    if (!auto || auto.gaveUp) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [auto]);
  React.useEffect(() => {
    if (!auto || auto.busy || auto.gaveUp || now < auto.nextAt) return;
    const list = lookupPending();
    if (!list.length) { setAuto(null); return; }
    setAuto((a) => (a ? { ...a, busy: true } : a));
    void retry(list).then((res) => {
      const left = lookupPending().length;
      if (!left || !res.failed) { setAuto(null); toast.success("Arama tablosu hazır — ürünler yayınlandı."); return; }
      const attempt = (auto.attempt ?? 0) + 1;
      const delay = [60, 90, 120, 180][Math.min(attempt, 3)] * 1000;
      if (Date.now() - auto.startedAt > 25 * 60_000) { setAuto({ ...auto, attempt, busy: false, gaveUp: true }); return; }
      setAuto({ ...auto, attempt, busy: false, nextAt: Date.now() + delay });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, auto]);
  const fmtLeft = (ms: number) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

  const runGroup = async (kind: string, list: FailureRow[]) => {
    setBulk(kind);
    const pending = list.filter((r) => st[r.id]?.state !== "ok");
    if (list[0]?.fix === "link_sku") { let ok = 0; for (const r of pending) if (await linkOne(r)) ok++; toast.success(`${ok}/${pending.length} ürün eşleştirildi.`); }
    else { const r = await retry(pending); toast[r.failed ? "warning" : "success"](`${r.published} yayınlandı${r.failed ? `, ${r.failed} yine başarısız` : ""}.`); }
    setBulk(null);
  };
  const close = () => { if (changed.current) onChanged?.(); onClose(); };

  const groups = rows ? Object.values(rows.reduce<Record<string, FailureRow[]>>((acc, r) => { (acc[r.kind] ??= []).push(r); return acc; }, {})) : [];
  const solved = Object.values(st).filter((s) => s.state === "ok").length;
  const remaining = (rows?.length ?? 0) - solved;

  return (
    <Modal open onClose={close} title={<span className="flex items-center gap-1.5"><AlertTriangle className="size-4 text-[var(--sev-warning)]" /> {failures.length} ürün yayınlanamadı</span>} className="max-w-3xl">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {channelName ? <b className="text-foreground">{channelName}</b> : "Site"}: {published.toLocaleString("tr-TR")} ürün yayınlandı, {failures.length.toLocaleString("tr-TR")} ürün yayınlanamadı.
          Aşağıda her birinin nedeni ve önerilen çözüm var.{solved > 0 && <b className="ml-1 text-[var(--sev-success)]">{solved} sorun çözüldü.</b>}
        </p>
        {!rows && <div className="space-y-2"><div className="vt-skel h-20 rounded-lg" /><div className="vt-skel h-20 rounded-lg" /></div>}
        {groups.map((list) => {
          const g = list[0];
          const open = list.filter((r) => st[r.id]?.state !== "ok").length;
          return (
            <section key={g.kind} className="overflow-hidden rounded-xl border">
              <header className="flex flex-wrap items-start gap-3 bg-muted/30 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{g.title} <span className="font-normal text-muted-foreground">· {list.length} ürün</span></div>
                  <p className="text-xs text-muted-foreground">{g.hint}</p>
                </div>
                {(g.fix === "repair_lookup" || (g.kind === "duplicate_sku" && ghost)) && open > 0 && repair.state !== "done" && (
                  <Button size="sm" disabled={repair.state === "busy"} onClick={runRepair}>
                    {repair.state === "busy" ? <Loader2 className="size-4 animate-spin" /> : <Wrench className="size-4" />} Arama tablosunu onar
                  </Button>
                )}
                {(g.fix === "repair_lookup" || (g.kind === "duplicate_sku" && ghost)) && repair.state === "done" && open > 0 && (
                  <Button size="sm" variant="outline" disabled={!!bulk} onClick={async () => { setBulk(g.kind); const r = await retry(list.filter((x) => st[x.id]?.state !== "ok")); setBulk(null); toast[r.failed ? "warning" : "success"](`${r.published} yayınlandı${r.failed ? `, ${r.failed} yine başarısız — onarım sürüyor olabilir, biraz sonra tekrar deneyin` : ""}.`); }}>
                    {bulk === g.kind ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Tekrar dene ({open})
                  </Button>
                )}
                {g.fix && g.fix !== "open_product" && g.fix !== "open_site" && g.fix !== "repair_lookup" && open > 0 && (
                  <Button size="sm" disabled={!!bulk} onClick={() => runGroup(g.kind, list)}>
                    {bulk === g.kind ? <Loader2 className="size-4 animate-spin" /> : g.fix === "link_sku" ? <Link2 className="size-4" /> : <RefreshCw className="size-4" />}
                    {list.length > 1 ? `Hepsini: ${g.fixLabel?.toLocaleLowerCase("tr")}` : g.fixLabel} {list.length > 1 && `(${open})`}
                  </Button>
                )}
                {g.fix === "open_site" && <Button size="sm" variant="outline" asChild><Link href={`/channels/${channelId}?tab=settings`} target="_blank"><ExternalLink className="size-4" /> {g.fixLabel}</Link></Button>}
              </header>
              {(g.fix === "repair_lookup" || (g.kind === "duplicate_sku" && ghost)) && repair.state === "error" && repair.message && (
                <p className="border-t px-3 py-2 text-xs text-[var(--sev-critical)]">{repair.message}</p>
              )}
              {(g.fix === "repair_lookup" || (g.kind === "duplicate_sku" && ghost)) && repair.state === "done" && open > 0 && (
                <div className="flex items-start gap-2 border-t bg-[var(--sev-notice-soft)] px-3 py-2 text-xs text-[var(--sev-notice-fg)]">
                  {auto && !auto.gaveUp ? <Loader2 className="mt-px size-3.5 shrink-0 animate-spin" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
                  <span>
                    {auto?.gaveUp
                      ? "Site tabloyu 25 dakikada bitiremedi. Biraz sonra “Tekrar dene”ye basın ya da WordPress'te WooCommerce > Durum > Zamanlanmış Eylemler'de “wc_update_product_lookup_tables” işlerinin bitmesini bekleyin."
                      : auto?.busy ? "Ürünler deneniyor…"
                      : auto ? <>Site arama tablosunu arka planda yeniden kuruyor (büyük katalogda 5–15 dk). Ürünler otomatik deneniyor — {auto.attempt + 1}. deneme <b className="tabular-nums">{fmtLeft(auto.nextAt - now)}</b> sonra. Pencere açık kalırsa hazır olunca kendiliğinden yayınlanır; kapatırsanız ürünler İşlem Bekleyenler'de kalır, sonra tekrar yayınlayın.</>
                      : "Onarım yakın zamanda başlatıldı. Tablo hazır olunca “Tekrar dene” ile yayınlayın."}
                  </span>
                </div>
              )}
              <ul className="divide-y">
                {list.map((r) => {
                  const s = st[r.id];
                  return (
                    <li key={r.id} className={cn("flex flex-wrap items-start gap-3 px-3 py-2.5", s?.state === "ok" && "bg-[color-mix(in_srgb,var(--sev-success)_6%,transparent)]")}>
                      {r.image
                        // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
                        ? <img src={r.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain" />
                        : <span className="grid size-10 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
                      <div className="min-w-0 flex-1">
                        <Link href={`/msc/${r.id}`} target="_blank" className="line-clamp-1 text-sm font-medium hover:underline">{r.name}</Link>
                        <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                          {r.sku && <span className="font-mono">SKU {r.sku}</span>}
                          {r.warnings.map((w) => <span key={w} className="rounded bg-[var(--sev-warning-soft)] px-1.5 font-medium text-[var(--sev-warning-fg)]">{w}</span>)}
                        </div>
                        <details className="mt-0.5 text-[11px] text-muted-foreground"><summary className="cursor-pointer">Sitenin mesajı</summary><code className="break-all">{r.reason}</code></details>
                        {s?.message && <p className={cn("mt-1 flex items-start gap-1 text-xs", s.state === "ok" ? "text-[var(--sev-success)]" : "text-[var(--sev-critical)]")}>
                          {s.state === "ok" ? <CheckCircle2 className="mt-px size-3.5 shrink-0" /> : <XCircle className="mt-px size-3.5 shrink-0" />}{s.message}</p>}
                      </div>
                      {s?.state !== "ok" && (
                        r.fix === "repair_lookup" ? (repair.state === "done" ? <Button size="sm" variant="outline" disabled={s?.state === "busy" || !!bulk} onClick={() => retry([r])}>{s?.state === "busy" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Tekrar dene</Button> : null)
                          : r.fix === "link_sku" ? <Button size="sm" variant="outline" disabled={s?.state === "busy" || !!bulk} onClick={() => linkOne(r)}>{s?.state === "busy" ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Eşleştir</Button>
                          : r.fix === "retry" ? <Button size="sm" variant="outline" disabled={s?.state === "busy" || !!bulk} onClick={() => retry([r])}>{s?.state === "busy" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Tekrar dene</Button>
                          : r.fix === "open_product" ? <Button size="sm" variant="outline" asChild><Link href={`/msc/${r.id}`} target="_blank"><ExternalLink className="size-4" /> {r.fixLabel}</Link></Button> : null
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {rows && remaining > 0 && (
            <Button variant="outline" disabled={!!bulk || !rows.some((x) => st[x.id]?.state !== "ok" && x.fix !== "link_sku")} onClick={async () => {
              const list = rows.filter((x) => st[x.id]?.state !== "ok" && x.fix !== "link_sku");
              if (!list.length) return;
              setBulk("all"); const r = await retry(list); setBulk(null);
              toast[r.failed ? "warning" : "success"](`${r.published} yayınlandı${r.failed ? `, ${r.failed} yine başarısız` : ""}.`);
            }}>
              {bulk === "all" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Kalanları tekrar dene
            </Button>
          )}
          <Button onClick={close}>Kapat</Button>
        </div>
      </div>
    </Modal>
  );
}
