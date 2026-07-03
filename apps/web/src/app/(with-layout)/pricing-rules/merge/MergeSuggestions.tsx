"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Search, Zap, Barcode, ChevronRight, ChevronLeft, ArrowRight, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fmtTRY } from "@/lib/msc/pricing";
import { getMergePage, acceptMerge, rejectMerge, bulkAccept, bulkReject, acceptAllBarcode, type MergeCard, type MergeSide } from "./actions";

const PAGE_SIZE = 25;
type Method = "" | "barcode" | "trigram";

export function MergeSuggestions() {
  const [rows, setRows] = React.useState<MergeCard[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [barcodeCount, setBarcodeCount] = React.useState(0);
  const [pageCount, setPageCount] = React.useState(1);
  const [page, setPage] = React.useState(0);
  const [method, setMethod] = React.useState<Method>("");
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setRows(null);
    const r = await getMergePage(page, PAGE_SIZE, method || undefined, q || undefined);
    setRows(r.rows); setTotal(r.total); setBarcodeCount(r.barcodeCount); setPageCount(r.pageCount);
    setSel(new Set());
  }, [page, method, q]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(0); }, 400); return () => clearTimeout(t); }, [search]);

  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(key);
    const r = await fn();
    setBusy(null);
    if (r.ok) { toast.success(ok); await load(); } else toast.error(r.error ?? "İşlem başarısız");
  };
  const toggleSel = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allSelected = !!rows && rows.length > 0 && rows.every((r) => sel.has(r.id));
  const setTab = (m: Method) => { setMethod(m); setPage(0); };

  return (
    <div className="space-y-3">
      {/* Filtre + toplu barkod */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-md bg-muted/40 p-0.5">
          {([["", "Tümü"], ["barcode", "Barkod"], ["trigram", "Benzerlik"]] as [Method, string][]).map(([m, l]) => (
            <button key={m} type="button" onClick={() => setTab(m)}
              className={`rounded px-3 py-1 text-sm ${method === m ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
          ))}
        </div>
        <div className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-md border bg-transparent px-3">
          <Search className="size-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ürün adı, marka, barkod ara…" className="w-full bg-transparent text-sm outline-none" />
        </div>
        {barcodeCount > 0 && (
          <Button size="sm" variant="outline" className="border-primary/40 text-primary" disabled={busy !== null}
            onClick={() => run("allbc", async () => { const r = await acceptAllBarcode(); toast.success(`${r.count} barkod eşleşmesi birleştirildi.`); return { ok: r.ok }; }, "Toplu birleştirildi.")}>
            {busy === "allbc" ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />} Barkodları toplu birleştir ({barcodeCount})
          </Button>
        )}
      </div>

      {/* Toplu seçim bandı */}
      {sel.size > 0 && (
        <div className="flex items-center justify-between rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm">
          <span className="text-primary">{sel.size} öneri seçili</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => run("bulkA", async () => { const r = await bulkAccept([...sel]); toast.success(`${r.count} birleştirildi.`); return { ok: r.ok }; }, "Birleştirildi.")}><Check className="size-4" /> Birleştir</Button>
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => run("bulkR", () => bulkReject([...sel]), "Reddedildi.")}><X className="size-4" /> Reddet</Button>
          </div>
        </div>
      )}

      {/* Grid */}
      {rows === null ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">Bekleyen birleştirme önerisi yok.</p>
      ) : (
        <div className="divide-y overflow-hidden rounded-lg border">
          <div className="flex items-center gap-3 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <input type="checkbox" className="size-4 accent-primary" checked={allSelected} onChange={() => setSel(allSelected ? new Set() : new Set(rows.map((r) => r.id)))} aria-label="tümünü seç" />
            <span className="w-9" />
            <span className="flex-1">Yayınlanan ürün → aday tedarikçi</span>
            <span className="w-24">Eşleşme</span>
            <span className="w-28 text-right">Aksiyon</span>
          </div>
          {rows.map((r) => (
            <div key={r.id}>
              <div className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40 ${expanded === r.id ? "bg-accent/40" : ""}`} onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
                <input type="checkbox" className="size-4 accent-primary" checked={sel.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleSel(r.id)} aria-label="seç" />
                <Thumb src={r.cand.image} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.msc.name}</div>
                  <div className="flex items-center gap-1 truncate text-xs text-muted-foreground"><ArrowRight className="size-3 shrink-0" /> {r.cand.name} · {r.cand.supplier ?? r.cand.feed ?? "—"}</div>
                </div>
                <span className="w-24">
                  {r.method === "barcode"
                    ? <Badge variant="success" className="gap-1"><Barcode className="size-3" /> Barkod</Badge>
                    : <Badge variant="secondary">Benzerlik %{Math.round(r.score * 100)}</Badge>}
                </span>
                <div className="flex w-28 justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="ghost" className="size-8 p-0" title="İncele" onClick={() => setExpanded(expanded === r.id ? null : r.id)}><ChevronRight className={`size-4 transition-transform ${expanded === r.id ? "rotate-90" : ""}`} /></Button>
                  <Button size="sm" disabled={busy !== null} onClick={() => run(r.id, () => acceptMerge(r.id), "Birleştirildi.")}>{busy === r.id ? <Loader2 className="size-4 animate-spin" /> : "Birleştir"}</Button>
                </div>
              </div>
              {expanded === r.id && <Compare r={r} busy={busy} run={run} />}
            </div>
          ))}
        </div>
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Toplam {total} öneri · Sayfa {page + 1}/{pageCount}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}><ChevronLeft className="size-4" /> Önceki</Button>
            <Button size="sm" variant="outline" disabled={page + 1 >= pageCount} onClick={() => setPage((p) => p + 1)}>Sonraki <ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Thumb({ src, lg }: { src: string | null; lg?: boolean }) {
  const cls = lg ? "size-full" : "size-9";
  if (!src) return <div className={`${cls} flex shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground`}><Package className={lg ? "size-10" : "size-4"} /></div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={`${cls} shrink-0 rounded-md border object-cover`} />;
}

function Compare({ r, busy, run }: { r: MergeCard; busy: string | null; run: (k: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => Promise<void> }) {
  return (
    <div className="border-t bg-muted/20 p-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-3">
        <Side title="YAYINLANAN ÜRÜN" s={r.msc} />
        <div className="flex flex-col items-center justify-center text-muted-foreground">
          <ArrowRight className="size-5" />
          {r.method === "trigram" && <span className="mt-1 rounded bg-amber-500/15 px-1.5 text-xs text-amber-700 dark:text-amber-400">%{Math.round(r.score * 100)}</span>}
        </div>
        <Side title={`ADAY · ${r.cand.supplier ?? r.cand.feed ?? ""}`} s={r.cand} cheaper={r.cand.netCostTRY < r.msc.netCostTRY} />
      </div>
      <div className="mt-3 flex gap-2">
        <Button className="flex-1 border-emerald-500/40 text-emerald-600" variant="outline" disabled={busy !== null} onClick={() => run(r.id, () => acceptMerge(r.id), "Birleştirildi.")}><Check className="size-4" /> Aynı ürün — birleştir</Button>
        <Button className="flex-1 border-destructive/40 text-destructive" variant="outline" disabled={busy !== null} onClick={() => run(r.id, async () => rejectMerge(r.id), "Reddedildi.")}><X className="size-4" /> Farklı — reddet</Button>
      </div>
    </div>
  );
}

function Side({ title, s, cheaper }: { title: string; s: MergeSide; cheaper?: boolean }) {
  return (
    <div className="rounded-xl bg-background p-3">
      <div className="mb-2 truncate text-[11px] text-muted-foreground">{title}</div>
      <div className="mb-2 h-24 w-full"><Thumb src={s.image} lg /></div>
      <div className="text-sm font-medium">{s.name}</div>
      <div className="mb-2 text-xs text-muted-foreground">{s.brand ?? "—"}</div>
      <Kv k="Barkod" v={s.barcode || "—"} mono />
      <Kv k="Net maliyet" v={fmtTRY(s.netCostTRY)} strong={cheaper} />
      {s.stock !== undefined && <Kv k="Stok" v={String(s.stock)} />}
    </div>
  );
}
function Kv({ k, v, mono, strong }: { k: string; v: string; mono?: boolean; strong?: boolean }) {
  return <div className="flex justify-between py-0.5 text-xs"><span className="text-muted-foreground">{k}</span><span className={`${mono ? "font-mono" : ""} ${strong ? "font-semibold text-emerald-600" : ""}`}>{v}</span></div>;
}
