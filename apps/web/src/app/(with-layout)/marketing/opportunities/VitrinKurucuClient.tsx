"use client";
import React from "react";
import { toast } from "sonner";
import type { OpportunityWeights, PotentialProductRow } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Loader2, Store, Check, ImageOff, ThumbsUp, ThumbsDown, HelpCircle } from "lucide-react";
import { fetchPotentialProducts, type Margin, type ProductFilters } from "./actions";
import { BuildStoreModal } from "./BuildStoreModal";

const fmtTRY = (v: number | string) => `₺${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
const PAGE = 60;

/** Skor bandına göre analiz kovaları — sistem her ürünü marj + veri kalitesi + stok/fiyat istikrarı ile skorlar. */
const BUCKETS = [
  { key: "sellable", label: "Satılabilir", scoreMin: 60, scoreMax: undefined, icon: ThumbsUp, tone: "success" as const },
  { key: "maybe", label: "Kararsız", scoreMin: 40, scoreMax: 59.999, icon: HelpCircle, tone: "secondary" as const },
  { key: "avoid", label: "Tavsiye etmiyorum", scoreMin: undefined, scoreMax: 39.999, icon: ThumbsDown, tone: "outline" as const },
] as const;
type BucketKey = (typeof BUCKETS)[number]["key"];

/** Ürünün neden bu kovada olduğunu açıklayan güçlü/zayıf yönler (satırdaki sinyallerden anında türetilir). */
function reasonsFor(r: PotentialProductRow): { pros: string[]; cons: string[] } {
  const pros: string[] = [], cons: string[] = [];
  (r.images?.length ?? 0) > 0 ? pros.push("Görselli") : cons.push("Görsel yok");
  (r.brand ?? "").trim() ? pros.push("Markalı") : cons.push("Marka yok");
  (r.vat ?? "").trim() ? null : cons.push("KDV yok");
  (r.category ?? "").trim() ? null : cons.push("Kategori yok");
  const stock = r.stock ?? 0;
  if (stock <= 0) cons.push("Stok yok"); else if (stock < 3) cons.push("Stok az"); else pros.push("Stokta");
  return { pros, cons };
}

export function VitrinKurucuClient({ initialWeights: _initialWeights }: { initialWeights: OpportunityWeights }) {
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const margin: Margin = React.useMemo(() => ({ type: mType, value: Number(mValue) || 0 }), [mType, mValue]);
  const [applied, setApplied] = React.useState<{ margin: Margin; search: string }>({ margin: { type: "percent", value: 40 }, search: "" });
  const [search, setSearch] = React.useState("");

  const [tab, setTab] = React.useState<BucketKey>("sellable");
  const [rows, setRows] = React.useState<PotentialProductRow[]>([]);
  const [page, setPage] = React.useState(0);
  const [total, setTotal] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [counts, setCounts] = React.useState<Record<BucketKey, number>>({ sellable: 0, maybe: 0, avoid: 0 });

  // Çapraz-sekme + çapraz-sayfa seçim (tek Set). Analiz bilgisi de tutulur ki alt çubuk özetleyebilsin.
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [buildOpen, setBuildOpen] = React.useState(false);

  const bucket = BUCKETS.find((b) => b.key === tab)!;
  const bandFilters = React.useCallback((b: (typeof BUCKETS)[number]): ProductFilters => ({ scoreMin: b.scoreMin, scoreMax: b.scoreMax }), []);

  // Sekme rozetleri için 3 kovanın adetleri (marj/arama değişince).
  React.useEffect(() => {
    let alive = true;
    Promise.all(BUCKETS.map((b) => fetchPotentialProducts({ pageIndex: 0, pageSize: 1, margin: applied.margin, search: applied.search || undefined, sort: { id: "score", desc: true }, filters: bandFilters(b) }).then((r) => r.total).catch(() => 0)))
      .then((ts) => { if (alive) setCounts({ sellable: ts[0], maybe: ts[1], avoid: ts[2] }); });
    return () => { alive = false; };
  }, [applied, bandFilters]);

  const load = React.useCallback(async (pageIndex: number, append: boolean) => {
    setBusy(true);
    try {
      const r = await fetchPotentialProducts({ pageIndex, pageSize: PAGE, margin: applied.margin, search: applied.search || undefined, sort: { id: "score", desc: true }, filters: bandFilters(bucket) });
      setTotal(r.total); setPage(pageIndex);
      setRows((prev) => (append ? [...prev, ...r.rows] : r.rows));
    } catch { toast.error("Ürünler yüklenemedi"); }
    finally { setBusy(false); }
  }, [applied, bucket, bandFilters]);
  React.useEffect(() => { setRows([]); void load(0, false); /* sekme ya da filtre değişince baştan */ }, [tab, applied, load]);

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selectVisible = () => setSel((s) => { const n = new Set(s); rows.forEach((r) => n.add(r.id)); return n; });
  const unselectVisible = () => setSel((s) => { const n = new Set(s); rows.forEach((r) => n.delete(r.id)); return n; });
  const clearAll = () => setSel(new Set());

  const apply = () => setApplied({ margin, search: search.trim() });
  const visibleSelected = rows.filter((r) => sel.has(r.id)).length;

  return (
    <div className="space-y-4">
      <Card><CardContent className="flex flex-wrap items-end gap-3 pt-6">
        <div className="space-y-1"><Label>Hedef Marj</Label>
          <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
        </div>
        <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-24" /></div>
        <div className="space-y-1 grow"><Label>Ürün ara</Label><Input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} placeholder="Ürün adı" /></div>
        <Button variant="outline" onClick={apply}>Uygula</Button>
      </CardContent></Card>

      <p className="text-xs text-muted-foreground">Sistem her ürünü <strong>marj + veri kalitesi + stok/fiyat istikrarı</strong> ile analiz edip kovalara ayırır ve nedenini gösterir. Skor <strong>tahmini satılabilirlik</strong>tir (arz-tarafı) — garanti satış değildir.</p>

      <Tabs value={tab} onValueChange={(v) => setTab(v as BucketKey)}>
        <TabsList>
          {BUCKETS.map((b) => (
            <TabsTrigger key={b.key} value={b.key} className="gap-1.5">
              <b.icon className="size-3.5" /> {b.label}
              <Badge variant={b.tone} className="ml-1 h-5 px-1.5 text-[11px]">{counts[b.key].toLocaleString("tr-TR")}</Badge>
            </TabsTrigger>
          ))}
        </TabsList>

        {BUCKETS.map((b) => (
          <TabsContent key={b.key} value={b.key} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">{total.toLocaleString("tr-TR")} ürün · {visibleSelected} görünende seçili</span>
              <div className="ml-auto flex items-center gap-1.5">
                <Button variant="ghost" size="sm" className="h-8" onClick={selectVisible}>Görünenleri seç</Button>
                <Button variant="ghost" size="sm" className="h-8" onClick={unselectVisible}>Kaldır</Button>
              </div>
            </div>

            {busy && rows.length === 0 ? (
              <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {rows.map((p) => {
                  const on = sel.has(p.id); const { pros, cons } = reasonsFor(p); const img = p.images?.[0];
                  return (
                    <button key={p.id} type="button" onClick={() => toggle(p.id)}
                      className={`flex items-start gap-3 rounded-lg border p-2.5 text-left transition-colors hover:bg-muted/40 ${on ? "border-primary bg-primary/5" : ""}`}>
                      {img
                        ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="" className="size-12 shrink-0 rounded object-cover" />
                        : <div className="flex size-12 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="line-clamp-2 text-[13px] font-medium">{p.name ?? p.matchValue}</p>
                          <Badge variant={b.tone} className="shrink-0">{p.score ?? 0}</Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{p.brand ?? "markasız"} · {p.priceConverted ? fmtTRY(p.priceConverted) : "fiyat yok"} · stok {p.stock ?? 0}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {cons.map((c) => <span key={c} className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-400">{c}</span>)}
                          {cons.length === 0 && pros.slice(0, 2).map((c) => <span key={c} className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-400">{c}</span>)}
                        </div>
                      </div>
                      <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border ${on ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{on && <Check className="size-3.5" />}</span>
                    </button>
                  );
                })}
                {rows.length === 0 && !busy && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">Bu kovada ürün yok.</p>}
              </div>
            )}

            {rows.length < total && (
              <div className="flex justify-center">
                <Button variant="outline" size="sm" onClick={() => void load(page + 1, true)} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Daha fazla ({(total - rows.length).toLocaleString("tr-TR")})</Button>
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      {sel.size > 0 && (
        <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 backdrop-blur">
          <div className="text-sm">
            <span className="font-medium text-primary">{sel.size} ürün seçili</span>
            <span className="text-muted-foreground"> — kategori ağacı (mevcuda uyanı ekle, gerekirse genişlet) + marka + vergi otomatik</span>
          </div>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={clearAll}>Temizle</Button>
          <Button onClick={() => setBuildOpen(true)}><Store className="size-4" /> İşleme başla</Button>
        </div>
      )}

      <Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="İşleme başla — WooCommerce'ye aktar">
        {buildOpen && <BuildStoreModal ids={[...sel]} margin={applied.margin} onClose={() => setBuildOpen(false)} onDone={() => { setBuildOpen(false); setSel(new Set()); void load(0, false); }} />}
      </Modal>
    </div>
  );
}
