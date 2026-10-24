"use client";
// Manuel (muadil) eşleştirme: temel ürünü seç → diğer tedarikçilerden muadilleri (öneri + arama) işaretle → eşleştir.
// Karşılaştırma anında görünür: net maliyet, stok, son 30 gün fiyat değişimi, temel ürüne göre fark.
import React from "react";
import { toast } from "sonner";
import { Loader2, Search, Link2, X, Check, ArrowLeft, TrendingDown, TrendingUp, Minus } from "lucide-react";
import type { PoolProductHit, PriceTrend } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { tlu, unitOf, UnitPrice, UnitVerdict } from "./unit";
import { searchPoolAction, manualCompareAction, manualMatchAction, manualUnmatchAction, type ManualCompare } from "./actions";


export function TrendBadge({ t }: { t?: PriceTrend | null }) {
  if (!t || t.changePct == null) return <span className="text-xs text-muted-foreground" title="Son 30 günde fiyat geçmişi yok">—</span>;
  if (t.changePct === 0) return <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground" title="Son 30 günde değişmedi"><Minus className="size-3" /> %0</span>;
  const down = t.changePct < 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${down ? "text-emerald-600" : "text-destructive"}`}
      title={`Son 30 gün: ${t.past ?? "?"} → ${t.current ?? "?"} (liste fiyatı)${t.lastChangeAt ? ` · son değişim ${new Date(t.lastChangeAt).toLocaleDateString("tr-TR")}` : ""}`}>
      {down ? <TrendingDown className="size-3.5" /> : <TrendingUp className="size-3.5" />} {down ? "" : "+"}%{Math.abs(t.changePct).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}
    </span>
  );
}

function ProductLine({ p, right }: { p: PoolProductHit; right?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="relative block size-11 shrink-0 overflow-hidden rounded border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.image ? <img src={p.image} alt="" className="absolute inset-0 h-full w-full object-contain p-0.5" loading="lazy" /> : null}
      </span>
      <div className="min-w-0 flex-1 text-xs">
        <div className="font-semibold">{p.supplierName}{p.mscId && <span className="ml-1.5 rounded bg-primary/10 px-1 text-[10px] font-medium text-primary">Kartın</span>}</div>
        <div className="text-sm leading-snug">{p.name}</div>
        <div className="text-muted-foreground">{[p.brand, p.sku && `SKU ${p.sku}`, p.gtin && `Barkod ${p.gtin}`].filter(Boolean).join(" · ")}</div>
      </div>
      <div className="shrink-0 text-right text-xs tabular-nums">
        <UnitPrice cost={p.netCost} pack={p.pack} />
        <div className={(p.stock ?? 0) > 0 ? "text-emerald-600" : "text-destructive"}>Stok {p.stock ?? 0}</div>
      </div>
      {right}
    </div>
  );
}

export function ManualMatchModal({ open, onClose, baseId: initialBaseId, onChanged }: { open: boolean; onClose: () => void; baseId?: string | null; onChanged?: () => void }) {
  const [baseId, setBaseId] = React.useState<string | null>(initialBaseId ?? null);
  const [data, setData] = React.useState<ManualCompare | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [onlyMsc, setOnlyMsc] = React.useState(true);
  const [hits, setHits] = React.useState<PoolProductHit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [picked, setPicked] = React.useState<Map<string, PoolProductHit>>(new Map());
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => { if (open) { setBaseId(initialBaseId ?? null); setPicked(new Map()); setQ(""); setHits([]); } }, [open, initialBaseId]);
  const load = React.useCallback(async (id: string) => { setLoading(true); setData(await manualCompareAction(id).catch(() => null)); setLoading(false); }, []);
  React.useEffect(() => { if (open && baseId) load(baseId); else setData(null); }, [open, baseId, load]);

  // Arama: temel seçilmeden → temel ürün; seçildikten sonra → diğer tedarikçilerde muadil.
  React.useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return; }
    const h = setTimeout(async () => {
      setSearching(true);
      setHits(await searchPoolAction(t, baseId && data ? { excludeSupplierKey: data.base.supplierKey } : { onlyMsc }).catch(() => []));
      setSearching(false);
    }, 300);
    return () => clearTimeout(h);
  }, [q, baseId, data, onlyMsc]);

  const toggle = (p: PoolProductHit) => setPicked((m) => { const n = new Map(m); if (n.has(p.id)) n.delete(p.id); else n.set(p.id, p); return n; });
  const match = async () => {
    if (!baseId || !picked.size) return;
    setSaving(true);
    const r = await manualMatchAction(baseId, [...picked.keys()]);
    setSaving(false);
    if (!r.ok) { toast.error(r.error ?? "Eşleştirilemedi."); return; }
    toast.success(`${r.count} muadil eşleştirildi — listede birkaç dakika içinde “Manuel” olarak görünür.`);
    setPicked(new Map()); setQ(""); setHits([]);
    load(baseId); onChanged?.();
  };
  const unmatch = async (id: string) => {
    if (!baseId) return;
    const r = await manualUnmatchAction(baseId, id);
    if (!r.ok) { toast.error(r.error ?? "Kaldırılamadı."); return; }
    toast.success("Eşleşme kaldırıldı.");
    load(baseId); onChanged?.();
  };

  const base = data?.base;
  const rows = base ? [base, ...data!.matches] : [];
  // Kıyas birim (adet) fiyatıyla ("50 Li" ₺220 → adet ₺4,40).
  const u = (r: PoolProductHit) => unitOf(r.netCost, r.pack);
  const minCost = Math.min(...rows.map((r) => u(r) ?? Infinity));

  return (
    <Modal open={open} onClose={onClose} title="Manuel eşleştirme (muadil)" className="w-[96vw] max-w-[1100px]">
      <div className="space-y-4">
        {!baseId ? (
          <>
            <p className="text-sm text-muted-foreground">Önce kendi ürününü seç (ör. X tedarikçisinden çektiğin delgeç). Sonra diğer tedarikçilerdeki muadillerini bağlayıp fiyatlarını anında karşılaştır.</p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-60 flex-1">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input className="pl-8" autoFocus placeholder="Ürün adı, SKU, barkod, marka…" value={q} onChange={(e) => setQ(e.target.value)} />
                {searching && <Loader2 className="absolute right-2.5 top-2.5 size-4 animate-spin text-muted-foreground" />}
              </div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={onlyMsc} onCheckedChange={setOnlyMsc} /> Yalnız kartı olanlar</label>
            </div>
            <div className="max-h-[55vh] space-y-1.5 overflow-y-auto">
              {hits.map((h) => (
                <button key={h.id} type="button" onClick={() => setBaseId(h.id)} className="block w-full rounded-md border p-2 text-left hover:border-primary hover:bg-primary/5">
                  <ProductLine p={h} />
                </button>
              ))}
              {q.trim().length >= 2 && !searching && hits.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">Sonuç yok.</div>}
            </div>
          </>
        ) : loading && !data ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          : !data ? <div className="py-8 text-center text-sm text-muted-foreground">Ürün bulunamadı.</div>
          : (
            <>
              {!initialBaseId && <Button variant="ghost" size="sm" onClick={() => { setBaseId(null); setQ(""); }}><ArrowLeft className="size-4" /> Başka ürün seç</Button>}

              {/* Anında karşılaştırma */}
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr><th className="px-3 py-2">Tedarikçi / Ürün</th><th className="px-3 py-2 text-right">Birim fiyat</th><th className="px-3 py-2 text-right">Senin ürününe göre (adet)</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2 text-right">30 gün fiyat</th><th className="px-3 py-2" /></tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((r, i) => {
                      const ur = u(r), ub = u(base!);
                      const diff = ur != null && ub != null && i > 0 ? ur - ub : null;
                      return (
                        <tr key={r.id} className={i === 0 ? "bg-sky-50/60 dark:bg-sky-950/30" : u(r) === minCost ? "bg-emerald-50/60 dark:bg-emerald-950/30" : undefined}>
                          <td className="px-3 py-2"><div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{i === 0 ? "Senin ürünün" : u(r) === minCost ? "En uygun muadil" : "Muadil"}</div><ProductLine p={r} /></td>
                          <td className="px-3 py-2 text-right"><UnitPrice cost={r.netCost} pack={r.pack} /></td>
                          <td className={`px-3 py-2 text-right tabular-nums ${diff == null ? "text-muted-foreground" : diff < 0 ? "text-emerald-600" : diff > 0 ? "text-destructive" : ""}`}>
                            {i === 0 ? "—" : diff == null ? "—" : <>{`${diff > 0 ? "+" : ""}${tlu(diff)}${ub ? ` (%${((diff / ub) * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })})` : ""}`}<div className="mt-0.5 flex justify-end"><UnitVerdict mine={{ cost: r.netCost, pack: r.pack }} other={{ cost: base!.netCost, pack: base!.pack }} /></div></>}
                          </td>
                          <td className={`px-3 py-2 text-right tabular-nums ${(r.stock ?? 0) > 0 ? "text-emerald-600" : "text-destructive"}`}>{r.stock ?? 0}</td>
                          <td className="px-3 py-2 text-right"><TrendBadge t={data.trends[r.id]} /></td>
                          <td className="px-3 py-2 text-right">{i > 0 && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => unmatch(r.id)} title="Muadil eşleşmesini kaldır"><X className="size-4" /></Button>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {data.matches.length === 0 && <div className="border-t px-3 py-3 text-sm text-muted-foreground">Henüz muadil bağlanmadı — aşağıdan seç.</div>}
              </div>

              {/* Muadil ekle: öneriler + arama */}
              <div className="space-y-2 rounded-lg border p-3">
                <div className="text-sm font-semibold">Muadil ekle <span className="font-normal text-muted-foreground">— diğer tedarikçilerden</span></div>
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input className="pl-8" placeholder="Muadil ara: ad, SKU, barkod, marka…" value={q} onChange={(e) => setQ(e.target.value)} />
                  {searching && <Loader2 className="absolute right-2.5 top-2.5 size-4 animate-spin text-muted-foreground" />}
                </div>
                <div className="max-h-[38vh] space-y-1.5 overflow-y-auto">
                  {(q.trim().length >= 2 ? hits : data.suggestions).filter((h) => h.id !== base!.id && !data.matches.some((m) => m.id === h.id)).map((h) => {
                    const on = picked.has(h.id);
                    return (
                      <button key={h.id} type="button" onClick={() => toggle(h)} className={`block w-full rounded-md border p-2 text-left ${on ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}>
                        <ProductLine p={h} right={<span className={`flex size-5 shrink-0 items-center justify-center rounded border ${on ? "border-primary bg-primary text-primary-foreground" : ""}`}>{on && <Check className="size-3.5" />}</span>} />
                      </button>
                    );
                  })}
                  {q.trim().length < 2 && data.suggestions.length === 0 && <div className="py-4 text-center text-sm text-muted-foreground">Benzer ürün önerisi yok — yukarıdan ara.</div>}
                </div>
                <div className="flex items-center justify-between gap-2 border-t pt-2">
                  <span className="text-sm text-muted-foreground">{picked.size} ürün seçildi</span>
                  <Button onClick={match} disabled={!picked.size || saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Muadil olarak eşleştir ({picked.size})</Button>
                </div>
              </div>
            </>
          )}
      </div>
    </Modal>
  );
}
