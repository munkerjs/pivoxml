"use client";
// Toplu onay ekranı: AI hakemine düşen belirsiz çiftler yan yana; tek tek ya da toplu "Aynı / Farklı".
// Kararlar AI'ın önüne geçer ve kalıcıdır; "Grupları güncelle" ile listeye yansır.
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X, Search, RefreshCw, ChevronLeft, ChevronRight, Images, ImageIcon } from "lucide-react";
import type { PendingPair, PoolProductHit, PendingMode } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { Thumb } from "./Thumb";
import { imgUrl } from "@/lib/img";
import { tlu, unitOf, packLabel, UnitVerdict } from "./unit";
import { listPendingPairsAction, decidePairsAction, regroupAction, pendingCountsAction } from "./actions";

const keyOf = (p: PendingPair) => `${p.a.id}|${p.b.id}`;
const PAGE = 25;

/** Çiftin bir tarafı (grid hücresi): görsel (tıkla büyüt) + tedarikçi + ad + kod + net/min adet/stok. */
function Side({ p, other }: { p: PoolProductHit; other: PoolProductHit }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Thumb src={p.image} title={p.name} className="size-12" />
      <div className="min-w-0 text-xs leading-tight">
        <div className="font-semibold">{p.supplierName}</div>
        <div className="line-clamp-2 text-[13px]" title={p.name}>{p.name}</div>
        <div className="truncate text-muted-foreground">{[p.sku && `SKU ${p.sku}`, p.gtin && `Barkod ${p.gtin}`].filter(Boolean).join(" · ")}</div>
        <div className="tabular-nums"><strong>{tlu(unitOf(p.netCost, p.pack))}</strong>/adet{p.pack > 1 && <span className="text-muted-foreground"> ({packLabel(p.pack)} {tlu(p.netCost)})</span>}{p.minQty > 1 && <span className="text-amber-700 dark:text-amber-400"> · min {p.minQty}</span>} <span className="text-muted-foreground">· stok</span> {p.stock ?? 0}</div>
        <div className="mt-0.5"><UnitVerdict mine={{ cost: p.netCost, pack: p.pack }} other={{ cost: other.netCost, pack: other.pack }} /></div>
      </div>
    </div>
  );
}

const MODES: { key: PendingMode; label: string; hint: string }[] = [
  { key: "pending", label: "Bekleyenler", hint: "AI'ın henüz karar vermediği eşleşmeler." },
  { key: "ai_yes", label: "AI “aynı” dedi", hint: "AI hakeminin aynı ürün dediği çiftler — gruplara ve fiyat kıyasına girer; en kritik gözden geçirme burası." },
  { key: "ai_no", label: "AI “farklı” dedi", hint: "AI hakeminin farklı ürün dediği çiftler — yanlışsa Aynı diyerek eşleştir." },
];

export function PendingReview({ onDecided, initialMode = "pending" }: { onDecided: () => void; initialMode?: PendingMode }) {
  const [mode, setMode] = React.useState<PendingMode>(initialMode);
  const [counts, setCounts] = React.useState<Record<PendingMode, number> | null>(null);
  const loadCounts = React.useCallback(() => { pendingCountsAction().then(setCounts).catch(() => {}); }, []);
  React.useEffect(() => { loadCounts(); }, [loadCounts]);
  // Bekleyen yoksa ve kullanıcı özel görünüm seçmediyse AI kararlarını gözden geçirmeye geç.
  React.useEffect(() => { if (counts && initialMode === "pending" && counts.pending === 0 && counts.ai_yes > 0) setMode((m) => (m === "pending" ? "ai_yes" : m)); }, [counts, initialMode]);
  const [page, setPage] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [q, setQ] = React.useState("");
  const [data, setData] = React.useState<{ rows: PendingPair[]; total: number } | null>(null);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [decidedCount, setDecidedCount] = React.useState(0);

  React.useEffect(() => { const h = setTimeout(() => { setQ(search.trim()); setPage(0); }, 300); return () => clearTimeout(h); }, [search]);
  const load = React.useCallback(async () => { setData(await listPendingPairsAction({ pageIndex: page, pageSize: PAGE, search: q, mode }).catch(() => ({ rows: [], total: 0 }))); setSel(new Set()); }, [page, q, mode]);
  React.useEffect(() => { load(); }, [load]);

  // Görsel karşılaştırma: sayfadaki çiftin sırası; karar verilince liste tazelenir, aynı sıra bir sonraki çifti gösterir.
  const [cmp, setCmp] = React.useState<number | null>(null);
  const decide = async (pairs: PendingPair[], same: boolean) => {
    if (!pairs.length) return;
    setBusy(true);
    const r = await decidePairsAction(pairs.map((p) => ({ a: p.a.id, b: p.b.id })), same);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    setDecidedCount((n) => n + (r.count ?? 0));
    toast.success(`${r.count} çift “${same ? "Aynı" : "Farklı"}” olarak işaretlendi.`);
    await load(); loadCounts();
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
  const cmpPair = cmp != null ? rows[cmp] ?? null : null;
  // Sıradaki çiftin görsellerini önceden yükle: karar verince yeni çift beklemeden açılsın.
  React.useEffect(() => {
    const next = cmp != null ? rows[cmp + 1] : null;
    for (const src of [next?.a.image, next?.b.image]) { const u = imgUrl(src, 800); if (u) new Image().src = u; }
  }, [cmp, rows]);
  React.useEffect(() => { if (cmp != null && data && !rows[cmp]) setCmp(rows.length ? rows.length - 1 : null); }, [cmp, data, rows]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm">
        {MODES.map((m) => (
          <button key={m.key} type="button" onClick={() => { setMode(m.key); setPage(0); }} title={m.hint}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${mode === m.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {m.label} <span className="ml-1 rounded bg-muted px-1.5 text-xs tabular-nums">{(counts?.[m.key] ?? 0).toLocaleString("tr-TR")}</span>
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {mode === "pending" ? <>Sistemin ve AI&apos;ın emin olamadığı eşleşmeler.</> : <>AI hakeminin kararlarını kontrol et: doğruysa onayla, yanlışsa çevir.</>}
        {" "}İki ürünü karşılaştırıp <strong>Aynı</strong> ya da <strong>Farklı</strong> de; kararın kalıcıdır ve AI&apos;ın önüne geçer. Bitirince <strong>Grupları güncelle</strong>.
      </p>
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
                  <th className="w-56 px-2 py-2">{mode === "pending" ? "Neden belirsiz" : "AI kararı"}</th><th className="w-32 px-2 py-2 text-right">Karar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((p) => {
                  const k = keyOf(p), on = sel.has(k);
                  return (
                    <tr key={k} className={on ? "bg-primary/5" : "hover:bg-muted/30"}>
                      <td className="px-2 py-1.5"><input type="checkbox" checked={on} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} aria-label="Seç" /></td>
                      <td className="max-w-[340px] px-2 py-1.5"><Side p={p.a} other={p.b} /></td>
                      <td className="px-1 py-1.5 text-center text-xs tabular-nums text-muted-foreground">{p.score ? `%${Math.round(p.score * 100)}` : "⇄"}</td>
                      <td className="max-w-[340px] px-2 py-1.5"><Side p={p.b} other={p.a} /></td>
                      <td className="px-2 py-1.5 text-xs text-muted-foreground"><AiVerdict p={p} />{p.reasons.join(" · ") || "—"}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right">
                        <Button size="icon" variant="outline" className="size-8" onClick={() => setCmp(rows.indexOf(p))} title="Görsel karşılaştır"><Images className="size-4" /></Button>{" "}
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

      {cmpPair && (
        <CompareModal pair={cmpPair} index={cmp!} count={rows.length} busy={busy}
          onDecide={(same) => decide([cmpPair], same)} onMove={(d) => setCmp((i) => Math.min(Math.max((i ?? 0) + d, 0), rows.length - 1))} onClose={() => setCmp(null)} />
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

/** İki ürünün görselini ekranın ortasında yan yana (1:1) gösterir; altında Aynı / Farklı. Kısayol: A = aynı, F = farklı, ←/→ gezin. */
function CompareModal({ pair, index, count, busy, onDecide, onMove, onClose }: {
  pair: PendingPair; index: number; count: number; busy: boolean;
  onDecide: (same: boolean) => void; onMove: (delta: number) => void; onClose: () => void;
}) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onMove(-1);
      else if (e.key === "ArrowRight") onMove(1);
      else if (!busy && (e.key === "a" || e.key === "A")) onDecide(true);
      else if (!busy && (e.key === "f" || e.key === "F")) onDecide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onDecide, onMove, onClose]);

  const Box = ({ p, other }: { p: PoolProductHit; other: PoolProductHit }) => (
    <div className="min-w-0 space-y-2">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.image ? <img src={imgUrl(p.image, 800) ?? p.image} alt="" className="absolute inset-0 h-full w-full object-contain p-2" />
          : <span className="absolute inset-0 flex items-center justify-center text-muted-foreground"><ImageIcon className="size-8" /></span>}
      </div>
      <div className="text-sm">
        <div className="font-semibold">{p.supplierName}</div>
        <div className="line-clamp-2 leading-snug" title={p.name}>{p.name}</div>
        <div className="truncate text-xs text-muted-foreground">{[p.sku && `SKU ${p.sku}`, p.gtin && `Barkod ${p.gtin}`].filter(Boolean).join(" · ") || "SKU/barkod yok"}</div>
        <div className="text-xs tabular-nums"><strong className="text-sm">{tlu(unitOf(p.netCost, p.pack))}</strong>/adet{p.pack > 1 && <span className="text-muted-foreground"> · {packLabel(p.pack)} paket {tlu(p.netCost)}</span>}{p.minQty > 1 && <span className="text-amber-700 dark:text-amber-400"> · min {p.minQty} adet</span>} <span className="text-muted-foreground">· stok</span> {p.stock ?? 0}</div>
        <div className="mt-1"><UnitVerdict mine={{ cost: p.netCost, pack: p.pack }} other={{ cost: other.netCost, pack: other.pack }} /></div>
      </div>
    </div>
  );

  return (
    <Modal open onClose={onClose} title={`Görsel karşılaştır · ${index + 1} / ${count}`} className="w-[96vw] max-w-[920px]">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Box p={pair.a} other={pair.b} />
          <Box p={pair.b} other={pair.a} />
        </div>
        <div className="text-center text-xs text-muted-foreground"><AiVerdict p={pair} />{pair.reasons.join(" · ")}</div>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <Button variant="ghost" size="icon" className="size-9" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Önceki çift"><ChevronLeft className="size-5" /></Button>
          <div className="flex gap-2">
            <Button size="lg" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={() => onDecide(true)}><Check className="size-5" /> Aynı ürün <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">A</kbd></Button>
            <Button size="lg" variant="destructive" disabled={busy} onClick={() => onDecide(false)}><X className="size-5" /> Farklı <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">F</kbd></Button>
          </div>
          <Button variant="ghost" size="icon" className="size-9" disabled={index + 1 >= count} onClick={() => onMove(1)} aria-label="Sonraki çift"><ChevronRight className="size-5" /></Button>
        </div>
      </div>
    </Modal>
  );
}

/** AI hakeminin kararı + gerekçesi (gözden geçirme görünümünde). */
function AiVerdict({ p }: { p: PendingPair }) {
  if (p.status !== "ai_yes" && p.status !== "ai_no") return null;
  const yes = p.status === "ai_yes";
  return (
    <div className="mb-0.5">
      <span className={`mr-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${yes ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"}`}>AI: {yes ? "Aynı" : "Farklı"}</span>
      {p.aiReason && <span className="text-foreground">{p.aiReason}</span>}
    </div>
  );
}
