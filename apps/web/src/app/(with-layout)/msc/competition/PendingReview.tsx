"use client";
// Toplu onay ekranı: AI hakemine düşen belirsiz çiftler yan yana; tek tek ya da toplu "Aynı / Farklı".
// Kararlar AI'ın önüne geçer ve kalıcıdır; "Grupları güncelle" ile listeye yansır.
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Search, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import type { PendingPair, PoolProductHit } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Thumb } from "./Thumb";
import { listPendingPairsAction, decidePairsAction, regroupAction } from "./actions";

const tl = (n: number | null | undefined) => (n == null ? "—" : `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const keyOf = (p: PendingPair) => `${p.a.id}|${p.b.id}`;
const PAGE = 25;

/** Çiftin bir tarafı (grid hücresi): görsel (tıkla büyüt) + tedarikçi + ad + kod + net/min adet/stok. */
function Side({ p }: { p: PoolProductHit }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Thumb src={p.image} title={p.name} className="size-12" />
      <div className="min-w-0 text-xs leading-tight">
        <div className="font-semibold">{p.supplierName}</div>
        <div className="line-clamp-2 text-[13px]" title={p.name}>{p.name}</div>
        <div className="truncate text-muted-foreground">{[p.sku && `SKU ${p.sku}`, p.gtin && `Barkod ${p.gtin}`].filter(Boolean).join(" · ")}</div>
        <div className="tabular-nums"><strong>{tl(p.netCost)}</strong>{p.minQty > 1 && <span className="text-amber-700 dark:text-amber-400"> · min {p.minQty}</span>} <span className="text-muted-foreground">· stok</span> {p.stock ?? 0}</div>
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
        <Button size="sm" variant="outline" disabled={busy || !selected.length} onClick={() => decide(selected, true)}><Check className="size-4" /> Seçilenler aynı ({selected.length})</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={busy || !selected.length} onClick={() => decide(selected, false)}><X className="size-4" /> Seçilenler farklı</Button>
        <Button size="sm" className="ml-auto" onClick={regroup}><RefreshCw className="size-4" /> Grupları güncelle{decidedCount ? ` (${decidedCount} karar)` : ""}</Button>
      </div>

      {!data ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        : rows.length === 0 ? <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">Onay bekleyen eşleşme yok.</div>
        : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-8 px-2 py-2"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map(keyOf)))} aria-label="Sayfadakileri seç" /></th>
                  <th className="px-2 py-2">Ürün A</th><th className="w-14 px-1 py-2 text-center">Benzerlik</th><th className="px-2 py-2">Ürün B</th>
                  <th className="w-56 px-2 py-2">Neden belirsiz</th><th className="w-24 px-2 py-2 text-right">Karar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((p) => {
                  const k = keyOf(p), on = sel.has(k);
                  return (
                    <tr key={k} className={on ? "bg-primary/5" : "hover:bg-muted/30"}>
                      <td className="px-2 py-1.5"><input type="checkbox" checked={on} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} aria-label="Seç" /></td>
                      <td className="max-w-[340px] px-2 py-1.5"><Side p={p.a} /></td>
                      <td className="px-1 py-1.5 text-center text-xs tabular-nums text-muted-foreground">{p.score ? `%${Math.round(p.score * 100)}` : "⇄"}</td>
                      <td className="max-w-[340px] px-2 py-1.5"><Side p={p.b} /></td>
                      <td className="px-2 py-1.5 text-xs text-muted-foreground">{p.reasons.join(" · ") || "—"}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right">
                        <Button size="icon" variant="outline" className="size-8 text-emerald-700" disabled={busy} onClick={() => decide([p], true)} title="Aynı ürün"><Check className="size-4" /></Button>{" "}
                        <Button size="icon" variant="outline" className="size-8 text-destructive" disabled={busy} onClick={() => decide([p], false)} title="Farklı ürün"><X className="size-4" /></Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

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
