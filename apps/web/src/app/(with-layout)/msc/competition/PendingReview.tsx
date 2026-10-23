"use client";
// Toplu onay ekranı: AI hakemine düşen belirsiz çiftler yan yana; tek tek ya da toplu "Aynı / Farklı".
// Kararlar AI'ın önüne geçer ve kalıcıdır; "Grupları güncelle" ile listeye yansır.
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Search, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import type { PendingPair, PoolProductHit } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listPendingPairsAction, decidePairsAction, regroupAction } from "./actions";

const tl = (n: number | null | undefined) => (n == null ? "—" : `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const keyOf = (p: PendingPair) => `${p.a.id}|${p.b.id}`;
const PAGE = 25;

function Side({ p }: { p: PoolProductHit }) {
  return (
    <div className="flex min-w-0 gap-2 rounded-md bg-muted/30 p-2">
      <span className="relative block size-14 shrink-0 overflow-hidden rounded border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.image ? <img src={p.image} alt="" className="absolute inset-0 h-full w-full object-contain p-0.5" loading="lazy" /> : null}
      </span>
      <div className="min-w-0 text-xs">
        <div className="font-semibold">{p.supplierName}</div>
        <div className="text-sm leading-snug">{p.name}</div>
        <div className="text-muted-foreground">{[p.brand, p.sku && `SKU ${p.sku}`, p.gtin && `Barkod ${p.gtin}`].filter(Boolean).join(" · ")}</div>
        <div className="tabular-nums"><strong>{tl(p.netCost)}</strong> <span className="text-muted-foreground">net · stok</span> {p.stock ?? 0}</div>
      </div>
    </div>
  );
}

export function PendingReview({ onDecided }: { onDecided: () => void }) {
  const [page, setPage] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [data, setData] = React.useState<{ rows: PendingPair[]; total: number } | null>(null);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [decidedCount, setDecidedCount] = React.useState(0);

  React.useEffect(() => { const h = setTimeout(() => { setQ(search.trim()); setPage(0); }, 300); return () => clearTimeout(h); }, [search]);
  const load = React.useCallback(async () => { setData(await listPendingPairsAction({ pageIndex: page, pageSize: PAGE, search: q }).catch(() => ({ rows: [], total: 0 }))); setSel(new Set()); }, [page, q]);
  React.useEffect(() => { load(); }, [load]);

  const decide = async (pairs: PendingPair[], same: boolean) => {
    if (!pairs.length) return;
    setBusy(true);
    const r = await decidePairsAction(pairs.map((p) => ({ a: p.a.id, b: p.b.id })), same);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    setDecidedCount((n) => n + (r.count ?? 0));
    toast.success(`${r.count} çift “${same ? "Aynı" : "Farklı"}” olarak işaretlendi.`);
    load();
  };
  const regroup = async () => {
    const r = await regroupAction();
    toast.info(r.queued ? "Gruplar güncelleniyor — birkaç dakika içinde listeye yansır." : "Analiz zaten çalışıyor; bitince kararların yansır.");
    setDecidedCount(0); onDecided();
  };

  const rows = data?.rows ?? [];
  const allOn = rows.length > 0 && rows.every((p) => sel.has(keyOf(p)));
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));
  const selected = rows.filter((p) => sel.has(keyOf(p)));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Sistemin emin olamadığı eşleşmeler. İki ürünü karşılaştırıp <strong>Aynı</strong> ya da <strong>Farklı</strong> de; kararın kalıcıdır ve AI&apos;ın önüne geçer. Bitirince <strong>Grupları güncelle</strong>.</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Ürün adı, SKU, barkod…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map(keyOf)))} /> Sayfadakileri seç</label>
        <Button size="sm" variant="outline" disabled={busy || !selected.length} onClick={() => decide(selected, true)}><Check className="size-4" /> Seçilenler aynı ({selected.length})</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={busy || !selected.length} onClick={() => decide(selected, false)}><X className="size-4" /> Seçilenler farklı</Button>
        <Button size="sm" className="ml-auto" onClick={regroup}><RefreshCw className="size-4" /> Grupları güncelle{decidedCount ? ` (${decidedCount} karar)` : ""}</Button>
      </div>

      {!data ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        : rows.length === 0 ? <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">Onay bekleyen eşleşme yok.</div>
        : rows.map((p) => {
          const k = keyOf(p), on = sel.has(k);
          return (
            <div key={k} className={`rounded-lg border p-3 ${on ? "border-primary bg-primary/5" : ""}`}>
              <div className="grid items-stretch gap-2 md:grid-cols-[auto_1fr_auto_1fr]">
                <label className="flex items-center px-1"><input type="checkbox" checked={on} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} aria-label="Seç" /></label>
                <Side p={p.a} />
                <div className="flex flex-col items-center justify-center px-2 text-center text-[11px] text-muted-foreground"><span className="text-lg leading-none">⇄</span>{p.score ? `%${Math.round(p.score * 100)}` : ""}</div>
                <Side p={p.b} />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                <div className="text-xs"><span className="font-medium">Neden belirsiz:</span> {p.reasons.join(" · ") || "—"}</div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => decide([p], true)}><Check className="size-4" /> Aynı</Button>
                  <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => decide([p], false)}><X className="size-4" /> Farklı</Button>
                </div>
              </div>
            </div>
          );
        })}

      {data && data.total > PAGE && (
        <div className="flex items-center justify-end gap-1 text-sm">
          <Button variant="outline" size="icon" className="size-8" disabled={page === 0} onClick={() => setPage((x) => x - 1)} aria-label="Önceki"><ChevronLeft className="size-4" /></Button>
          <span className="px-2 tabular-nums">{page + 1} / {pages} · {data.total.toLocaleString("tr-TR")} çift</span>
          <Button variant="outline" size="icon" className="size-8" disabled={page + 1 >= pages} onClick={() => setPage((x) => x + 1)} aria-label="Sonraki"><ChevronRight className="size-4" /></Button>
        </div>
      )}
    </div>
  );
}
