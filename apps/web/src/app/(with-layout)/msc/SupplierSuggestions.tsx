"use client";
// Tedarikçi bağlantı önerileri: kaynağı olmayan (manuel) bir kartın SKU/barkodu bir tedarikçi XML'inde birebir tutuyorsa
// panel açıkken sağ altta bildirim çıkar → "İncele" ile popup: kabul et / başka kaynak seç / yoksay.
// Yoksayılanlar tarayıcıda (localStorage) tutulur; "Sonra" yalnız bu oturum için susturur (yeni öneri gelirse yine çıkar).
import * as React from "react";
import { toast } from "sonner";
import { ArrowRight, Boxes, Check, EyeOff, Lightbulb, Link2, Loader2, Search, X } from "lucide-react";
import type { SupplierLinkSuggestion } from "@velocity/db";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { supplierSuggestionKeys, supplierSuggestionList } from "@/lib/supplierSuggest/actions";
import { linkFeedSource } from "./[id]/sourceActions";
import { BulkSupplierLinkDialog } from "./BulkSupplierLinkDialog";

const DISMISSED = "velocity:supplier-suggest:dismissed";
const SNOOZED = "velocity:supplier-suggest:snoozed";
/** X ile kapatıldığında o anki öneri sayısı (kalıcı): sayı artmadıkça (yeni öneri gelmedikçe) bildirim tekrar çıkmaz. */
const CLOSED = "velocity:supplier-suggest:closed";
const OPEN_EVENT = "velocity:supplier-suggestions:open";
const COUNT_EVENT = "velocity:supplier-suggestions:count";
const POLL_MS = 10 * 60_000;
const TOAST_ID = "supplier-suggestions";
const keyOf = (s: { mscId: string; fpId: string }) => `${s.mscId}:${s.fpId}`;

function readDismissed(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISSED) ?? "[]") as string[]); } catch { return new Set(); }
}
function writeDismissed(s: Set<string>) {
  try { localStorage.setItem(DISMISSED, JSON.stringify([...s].slice(-5000))); } catch { /* yoksay */ }
}
const announce = (n: number) => { (window as unknown as { __vtSuggestCount?: number }).__vtSuggestCount = n; window.dispatchEvent(new CustomEvent(COUNT_EVENT, { detail: n })); };

/** Panel genelinde (layout) bir kez: periyodik kontrol + bildirim + popup. */
export function SupplierSuggestionNotifier() {
  const [open, setOpenRaw] = React.useState(false);
  const lastFresh = React.useRef(0);
  const quiet = React.useRef(false); // programatik kapatma (toast.dismiss) X sayılmasın
  // Popup açıldıysa öneriler görülmüş sayılır: kapatınca bildirim hemen geri gelmesin (yalnız yeni öneri gelirse).
  const setOpen = React.useCallback((v: boolean) => {
    if (v) { try { sessionStorage.setItem(SNOOZED, String(lastFresh.current)); } catch { /* yoksay */ } }
    setOpenRaw(v);
  }, []);
  const check = React.useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const keys = await supplierSuggestionKeys().catch(() => [] as string[]);
    const dismissed = readDismissed();
    const fresh = keys.filter((k) => !dismissed.has(k));
    announce(fresh.length);
    lastFresh.current = fresh.length;
    if (!fresh.length) { quiet.current = true; toast.dismiss(TOAST_ID); setTimeout(() => { quiet.current = false; }, 500); return; }
    let snoozed = 0, closed = 0;
    try { snoozed = Number(sessionStorage.getItem(SNOOZED) ?? 0) || 0; closed = Number(localStorage.getItem(CLOSED) ?? 0) || 0; } catch { /* yoksay */ }
    if (snoozed && fresh.length <= snoozed) return;
    if (closed && fresh.length <= closed) return;
    toast(fresh.length === 1 ? "Yeni bir tedarikçi bağlantısı önerin var" : `${fresh.length.toLocaleString("tr-TR")} yeni tedarikçi bağlantısı önerin var`, {
      id: TOAST_ID, duration: Infinity, icon: <Lightbulb className="size-4 text-amber-500" />,
      description: "Kaynağı olmayan ürünlerin SKU/barkodu bir tedarikçi XML'inde birebir tutuyor. Bağlarsan fiyat ve stok XML'den güncellenir.",
      action: { label: "İncele", onClick: () => setOpen(true) },
      cancel: { label: "Sonra", onClick: () => { try { sessionStorage.setItem(SNOOZED, String(fresh.length)); } catch { /* yoksay */ } } },
      // X (ya da kaydırma): kalıcı sus — yalnız yeni öneri gelince tekrar göster. "Sonra" ise oturumluk erteler.
      onDismiss: () => {
        if (quiet.current) { quiet.current = false; return; }
        try { localStorage.setItem(CLOSED, String(fresh.length)); } catch { /* yoksay */ }
      },
    });
  }, [setOpen]);

  React.useEffect(() => {
    const first = window.setTimeout(check, 4000); // sayfa yüklemesini bekletmesin
    const iv = window.setInterval(check, POLL_MS);
    const onOpen = () => { quiet.current = true; toast.dismiss(TOAST_ID); setTimeout(() => { quiet.current = false; }, 500); setOpen(true); };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => { window.clearTimeout(first); window.clearInterval(iv); window.removeEventListener(OPEN_EVENT, onOpen); };
  }, [check, setOpen]);

  return open ? <SupplierSuggestionsModal onClose={() => { setOpen(false); void check(); }} /> : null;
}

/** Ürün listelerinin araç çubuğunda: popup'ı açar, bekleyen öneri sayısını gösterir. */
export function SupplierSuggestionsButton() {
  const [n, setN] = React.useState<number | null>(null);
  React.useEffect(() => {
    setN((window as unknown as { __vtSuggestCount?: number }).__vtSuggestCount ?? null);
    const on = (e: Event) => setN((e as CustomEvent<number>).detail);
    window.addEventListener(COUNT_EVENT, on);
    return () => window.removeEventListener(COUNT_EVENT, on);
  }, []);
  return (
    <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))} title="Kaynağı olmayan ürünler için tedarikçi XML'lerinde birebir eşleşmeler">
      <Lightbulb className="size-4 text-amber-500" /> Tedarikçi Önerileri
      {!!n && <span className="ml-0.5 rounded-md bg-amber-500 px-1.5 text-[11px] font-semibold text-white tabular-nums">{n.toLocaleString("tr-TR")}</span>}
    </Button>
  );
}

type RowState = { state?: "busy" | "linked" | "error"; message?: string };
const MATCH: Record<SupplierLinkSuggestion["match"], string> = { both: "SKU + barkod", sku: "SKU", barcode: "Barkod" };
const money = (v: string | null, cur: string | null) => v == null ? "—" : `${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 4 })} ${cur ?? "TRY"}`;
const PAGE = 50;

function SupplierSuggestionsModal({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = React.useState<SupplierLinkSuggestion[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dismissed, setDismissed] = React.useState<Set<string>>(() => readDismissed());
  const [st, setSt] = React.useState<Record<string, RowState>>({});
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [q, setQ] = React.useState("");
  const [match, setMatch] = React.useState<"" | SupplierLinkSuggestion["match"]>("");
  const [showDismissed, setShowDismissed] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const [bulk, setBulk] = React.useState<{ done: number; total: number } | null>(null);
  const [pick, setPick] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setRows(null); setError(null);
    const r = await supplierSuggestionList();
    if (!r.ok) setError(r.error ?? "Öneriler alınamadı."); else setRows(r.rows);
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const qn = q.trim().toLocaleLowerCase("tr-TR");
  const visible = (rows ?? []).filter((r) => (showDismissed || !dismissed.has(keyOf(r)) || st[r.mscId]?.state === "linked")
    && (!match || r.match === match)
    && (!qn || [r.mscName, r.mscSku, r.mscBarcode, r.fpName, r.supplierName, r.feedName].some((v) => v?.toLocaleLowerCase("tr-TR").includes(qn))));
  const pending = visible.filter((r) => st[r.mscId]?.state !== "linked");
  const pages = Math.max(1, Math.ceil(visible.length / PAGE));
  const shown = visible.slice(page * PAGE, page * PAGE + PAGE);
  React.useEffect(() => { setPage(0); }, [qn, match, showDismissed]);
  const linkedCount = Object.values(st).filter((s) => s.state === "linked").length;
  const openCount = (rows ?? []).filter((r) => !dismissed.has(keyOf(r)) && st[r.mscId]?.state !== "linked").length;

  const dismiss = (list: SupplierLinkSuggestion[], on = true) => {
    const next = new Set(dismissed);
    for (const r of list) { if (on) next.add(keyOf(r)); else next.delete(keyOf(r)); }
    setDismissed(next); writeDismissed(next);
    setSel((s) => { const n = new Set(s); list.forEach((r) => n.delete(r.mscId)); return n; });
  };
  const accept = async (r: SupplierLinkSuggestion) => {
    setSt((s) => ({ ...s, [r.mscId]: { state: "busy" } }));
    const res = await linkFeedSource(r.mscId, r.fpId).catch((e: Error) => ({ ok: false, error: e.message, conflict: undefined, synced: 0 }));
    if (res.ok) {
      setSt((s) => ({ ...s, [r.mscId]: { state: "linked", message: res.synced ? `Bağlandı · ${res.synced} sitede güncellendi` : "Bağlandı" } }));
      return true;
    }
    setSt((s) => ({ ...s, [r.mscId]: { state: "error", message: res.conflict ? "Kaynak bu arada başka karta bağlanmış — Başka seç ile çözün." : res.error ?? "Bağlanamadı." } }));
    return false;
  };
  const acceptMany = async (list: SupplierLinkSuggestion[]) => {
    setBulk({ done: 0, total: list.length });
    let ok = 0, done = 0;
    const queue = [...list];
    // 3 eşzamanlı: her bağlama yayınlı sitelere fiyat/stok gönderir; siteleri boğmasın.
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) { if (await accept(r)) ok++; done++; setBulk({ done, total: list.length }); }
    }));
    setBulk(null); setSel(new Set());
    toast.success(`${ok.toLocaleString("tr-TR")} ürün tedarikçisine bağlandı.${list.length - ok ? ` ${list.length - ok} ürün bağlanamadı.` : ""}`);
  };
  const selRows = pending.filter((r) => sel.has(r.mscId));
  const allOnPage = shown.filter((r) => st[r.mscId]?.state !== "linked");
  const pageAllSel = allOnPage.length > 0 && allOnPage.every((r) => sel.has(r.mscId));

  return (
    <>
      <Modal open onClose={() => !bulk && onClose()} title={<span className="flex items-center gap-1.5"><Lightbulb className="size-4 text-amber-500" /> Tedarikçi Bağlantı Önerileri</span>} className="max-w-6xl">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Kaynağı olmayan (manuel) ürünlerin SKU ya da barkodu bir tedarikçi XML'indeki ürünle <b className="text-foreground">birebir</b> tutuyor.
            Kabul edersen ürün o tedarikçiye bağlanır: liste fiyatı ve stok bundan sonra XML'den güncellenir ve yayında olduğu sitelere hemen gönderilir.
            Fiyat farkını kontrol et; uygun değilse <b className="text-foreground">Başka seç</b> ile farklı kaynak seçebilir ya da yoksayabilirsin.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün, SKU, barkod, tedarikçi ara…" className="pl-8" />
            </div>
            <select aria-label="Eşleşme türü" value={match} onChange={(e) => setMatch(e.target.value as typeof match)} className="h-(--control-h) rounded-md border border-input bg-card px-2.5 text-sm">
              <option value="">Tüm eşleşmeler</option><option value="both">SKU + barkod</option><option value="sku">Yalnız SKU</option><option value="barcode">Yalnız barkod</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} /> Yoksayılanları göster</label>
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{openCount.toLocaleString("tr-TR")} açık öneri{linkedCount ? ` · ${linkedCount} bağlandı` : ""}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
            <span className="text-sm">{selRows.length} seçili</span>
            <Button size="sm" disabled={!selRows.length || !!bulk} onClick={() => acceptMany(selRows)}>
              {bulk ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Seçilenleri kabul et
            </Button>
            <Button size="sm" variant="outline" disabled={!selRows.length || !!bulk} onClick={() => dismiss(selRows)}><EyeOff className="size-4" /> Seçilenleri yoksay</Button>
            {!!pending.length && !selRows.length && <button type="button" className="text-xs text-[var(--link)] hover:underline" onClick={() => setSel(new Set(pending.map((r) => r.mscId)))}>Listedeki tüm {pending.length.toLocaleString("tr-TR")} öneriyi seç</button>}
            {!!selRows.length && <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setSel(new Set())}>Seçimi temizle</button>}
            {bulk && <span className="ml-auto text-xs tabular-nums text-muted-foreground">Bağlanıyor {bulk.done} / {bulk.total}</span>}
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Sayfadakilerin tümünü seç" className="size-4 accent-primary" checked={pageAllSel}
                    onChange={() => setSel((s) => { const n = new Set(s); allOnPage.forEach((r) => (pageAllSel ? n.delete(r.mscId) : n.add(r.mscId))); return n; })} /></th>
                  <th className="px-3 py-2">Ürününüz</th><th className="w-6" /><th className="px-3 py-2">Önerilen tedarikçi ürünü</th>
                  <th className="px-3 py-2 text-right">Liste fiyatı</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {rows === null && !error && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mr-1 inline size-4 animate-spin" /> Öneriler hazırlanıyor…</td></tr>}
                {error && <tr><td colSpan={7} className="px-3 py-10 text-center text-destructive">{error} <button type="button" className="ml-1 underline" onClick={load}>Tekrar dene</button></td></tr>}
                {rows && !visible.length && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">{rows.length ? "Filtreye uyan öneri yok." : "Şu an öneri yok. Kaynağı olmayan ürünlerin hepsi ya bağlı ya da XML'de karşılığı yok."}</td></tr>}
                {shown.map((r) => {
                  const s = st[r.mscId] ?? {};
                  const isDismissed = dismissed.has(keyOf(r));
                  const priceDiff = r.mscListPrice != null && r.fpPrice != null && r.mscCurrency === r.fpCurrency && Number(r.mscListPrice) > 0
                    ? ((Number(r.fpPrice) - Number(r.mscListPrice)) / Number(r.mscListPrice)) * 100 : null;
                  return (
                    <tr key={r.mscId} className={cn("border-t align-top", s.state === "linked" && "bg-[color-mix(in_srgb,var(--sev-success)_6%,transparent)]", isDismissed && s.state !== "linked" && "opacity-60")}>
                      <td className="px-3 py-2.5"><input type="checkbox" aria-label={`${r.mscName} seç`} className="size-4 accent-primary" disabled={s.state === "linked" || s.state === "busy"}
                        checked={sel.has(r.mscId)} onChange={() => setSel((x) => { const n = new Set(x); if (n.has(r.mscId)) n.delete(r.mscId); else n.add(r.mscId); return n; })} /></td>
                      <td className="max-w-72 px-3 py-2.5">
                        <div className="flex gap-2">
                          {r.mscImage
                            // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
                            ? <img src={r.mscImage} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" />
                            : <span className="grid size-9 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
                          <div className="min-w-0">
                            <a href={`/msc/${r.mscId}`} target="_blank" rel="noreferrer" className="line-clamp-2 font-medium hover:underline">{r.mscName}</a>
                            <div className="truncate text-[11px] text-muted-foreground">SKU {r.mscSku ?? "—"} · Barkod {r.mscBarcode ?? "—"}</div>
                            <div className="text-[11px]">{r.publishedCount ? <span className="font-medium text-emerald-600">{r.publishedCount} sitede yayında</span> : <span className="text-muted-foreground">Yayında değil</span>}</div>
                          </div>
                        </div>
                      </td>
                      <td className="pt-4 text-muted-foreground"><ArrowRight className="size-4" /></td>
                      <td className="max-w-80 px-3 py-2.5">
                        <div className="line-clamp-2 font-medium">{r.fpName}</div>
                        <div className="truncate text-[11px] text-muted-foreground">{r.supplierName ?? "Tedarikçi"} · {r.feedName ?? "Feed"}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          <span className="rounded bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sev-success)]">{MATCH[r.match]} eşleşti</span>
                          {r.alternatives > 0 && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">+{r.alternatives} başka aday</span>}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs whitespace-nowrap tabular-nums">
                        <div className="text-muted-foreground">{money(r.mscListPrice, r.mscCurrency)}</div>
                        <div className="font-semibold">{money(r.fpPrice, r.fpCurrency)}</div>
                        {priceDiff != null && Math.abs(priceDiff) >= 1 && <div className={cn("text-[11px] font-medium", priceDiff > 0 ? "text-[var(--sev-warning-fg)]" : "text-emerald-600")}>{priceDiff > 0 ? "+" : ""}%{priceDiff.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}</div>}
                        {r.mscCurrency !== r.fpCurrency && <div className="text-[11px] text-[var(--sev-warning-fg)]">Para birimi değişir</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs whitespace-nowrap tabular-nums">
                        <div className="text-muted-foreground">{r.mscStock.toLocaleString("tr-TR")}</div>
                        <div className={cn("font-semibold", (r.fpStock ?? 0) <= 0 && "text-destructive")}>{r.fpStock == null ? "—" : r.fpStock.toLocaleString("tr-TR")}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {s.state === "linked" ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600"><Check className="size-3.5" /> {s.message}</span> : (
                          <div className="flex flex-wrap justify-end gap-1">
                            <Button size="sm" disabled={s.state === "busy" || !!bulk} onClick={() => accept(r)}>{s.state === "busy" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Kabul et</Button>
                            <Button size="sm" variant="outline" disabled={s.state === "busy" || !!bulk} onClick={() => setPick(r.mscId)}><Link2 className="size-4" /> Başka seç</Button>
                            {isDismissed
                              ? <Button size="sm" variant="ghost" onClick={() => dismiss([r], false)}>Geri al</Button>
                              : <Button size="sm" variant="ghost" disabled={s.state === "busy"} onClick={() => dismiss([r])} title="Bu öneriyi bir daha gösterme"><X className="size-4" /> Yoksay</Button>}
                          </div>
                        )}
                        {s.state === "error" && <div className="mt-1 max-w-56 text-right text-[11px] text-destructive">{s.message}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Önceki</Button>
              <span className="tabular-nums">{page + 1} / {pages}</span>
              <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Sonraki</Button>
            </div>
          )}
        </div>
      </Modal>
      {pick && <BulkSupplierLinkDialog ids={[pick]} onClose={() => setPick(null)} onChanged={() => { setSt((s) => ({ ...s, [pick]: { state: "linked", message: "Seçilen kaynağa bağlandı" } })); }} />}
    </>
  );
}
