"use client";
import React from "react";
import { toast } from "sonner";
import type { OpportunityCategory, OpportunityWeights, PotentialProductRow } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Loader2, Store, SlidersHorizontal, Check, X, ImageOff } from "lucide-react";
import { fetchOpportunityCategories, fetchPotentialProducts, type Margin } from "./actions";
import { BuildStoreModal } from "./BuildStoreModal";

const fmtTRY = (v: number | string) => `₺${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
const DRILL_CAP = 500; // ayıklama görünümünde kategori başına en fazla ürün (skora göre en iyileri)

/** Ürün "kaliteli" mi (ön-seçim için): iyi skor + stok var + görsel var. Zayıflar (görselsiz/stoksuz/düşük
 *  skor) baştan seçilmez → kullanıcının işi "ayıkla" değil "onayla" olur. */
const isQuality = (r: PotentialProductRow) => (r.score ?? 0) >= 40 && (r.stock ?? 0) > 0 && (r.images?.length ?? 0) > 0;
const scoreTone = (s: number): "success" | "secondary" | "outline" => (s >= 70 ? "success" : s >= 40 ? "secondary" : "outline");

export function VitrinKurucuClient({ initialWeights: _initialWeights }: { initialWeights: OpportunityWeights }) {
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const margin: Margin = React.useMemo(() => ({ type: mType, value: Number(mValue) || 0 }), [mType, mValue]);

  const [cats, setCats] = React.useState<OpportunityCategory[]>([]);
  const [catBusy, setCatBusy] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [applied, setApplied] = React.useState({ margin, search: "" });

  // Çapraz-kategori birikim: kategori → seçili HAVUZ ürün id'leri.
  const [selByCat, setSelByCat] = React.useState<Record<string, string[]>>({});
  const [buildOpen, setBuildOpen] = React.useState(false);

  // Ayıklama (drill) modalı durumu.
  const [drillCat, setDrillCat] = React.useState<string | null>(null);
  const [drillRows, setDrillRows] = React.useState<PotentialProductRow[]>([]);
  const [drillSel, setDrillSel] = React.useState<Set<string>>(new Set());
  const [drillBusy, setDrillBusy] = React.useState(false);
  const [drillTotal, setDrillTotal] = React.useState(0);
  const [topN, setTopN] = React.useState("");

  const loadCats = React.useCallback(async () => {
    setCatBusy(true);
    try {
      const r = await fetchOpportunityCategories({ pageIndex: 0, pageSize: 30, margin: applied.margin, sort: { id: "avgScore", desc: true }, search: applied.search || undefined });
      setCats(r.rows);
    } catch { toast.error("Kategoriler yüklenemedi"); }
    finally { setCatBusy(false); }
  }, [applied]);
  React.useEffect(() => { void loadCats(); }, [loadCats]);

  const openDrill = async (cat: string) => {
    setDrillCat(cat); setDrillBusy(true); setDrillRows([]); setTopN("");
    try {
      const r = await fetchPotentialProducts({ pageIndex: 0, pageSize: DRILL_CAP, margin: applied.margin, category: cat, sort: { id: "score", desc: true } });
      setDrillRows(r.rows); setDrillTotal(r.total);
      // Daha önce ayıklandıysa o seçimi geri getir; ilk kez ise kaliteli olanları ön-seç.
      const prev = selByCat[cat];
      setDrillSel(new Set(prev ?? r.rows.filter(isQuality).map((p) => p.id)));
    } catch { toast.error("Ürünler yüklenemedi"); }
    finally { setDrillBusy(false); }
  };

  const toggleRow = (id: string) => setDrillSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selectTopN = (n: number) => setDrillSel(new Set(drillRows.slice(0, Math.max(0, n)).map((p) => p.id)));
  const applyTopN = () => { const n = Number(topN); if (Number.isFinite(n) && n > 0) selectTopN(n); };
  const selectQuality = () => setDrillSel(new Set(drillRows.filter(isQuality).map((p) => p.id)));
  const selectNone = () => setDrillSel(new Set());

  const confirmDrill = () => {
    if (!drillCat) return;
    setSelByCat((m) => { const n = { ...m }; if (drillSel.size) n[drillCat] = [...drillSel]; else delete n[drillCat]; return n; });
    setDrillCat(null);
  };
  const clearCat = (cat: string) => setSelByCat((m) => { const n = { ...m }; delete n[cat]; return n; });

  const allSelectedIds = React.useMemo(() => Object.values(selByCat).flat(), [selByCat]);
  const selectedCatCount = Object.keys(selByCat).length;

  return (
    <div className="space-y-4">
      <Card><CardContent className="flex flex-wrap items-end gap-3 pt-6">
        <div className="space-y-1"><Label>Hedef Marj</Label>
          <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
        </div>
        <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-24" /></div>
        <div className="space-y-1 grow"><Label>Kategori ara</Label><Input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") setApplied({ margin, search: search.trim() }); }} placeholder="Kategori adı" /></div>
        <Button variant="outline" onClick={() => setApplied({ margin, search: search.trim() })}>Uygula</Button>
      </CardContent></Card>

      <p className="text-xs text-muted-foreground">Karışık mağaza için birden çok kategori ayıkla; skor <strong>tahmini satılabilirlik</strong>tir (marj + veri kalitesi + stok istikrarı) — garanti satış değildir.</p>

      {catBusy && cats.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cats.map((c) => {
            const sel = selByCat[c.category]?.length ?? 0;
            return (
              <Card key={c.category} className={sel ? "border-primary" : ""}>
                <CardContent className="space-y-2.5 pt-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 text-sm font-medium">{c.category}</p>
                    <Badge variant={scoreTone(c.avgScore)}>{c.avgScore}</Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>Ürün: <span className="text-foreground">{c.productCount.toLocaleString("tr-TR")}</span></span>
                    <span>Veri: <span className="text-foreground">%{c.avgDataQuality}</span></span>
                    <span className="col-span-2">Potansiyel kâr: <span className="font-medium text-emerald-600">{fmtTRY(c.potentialProfit)}</span></span>
                  </div>
                  {sel > 0 ? (
                    <div className="flex items-center gap-2">
                      <Badge variant="success" className="gap-1"><Check className="size-3" />{sel} ürün seçili</Badge>
                      <Button variant="ghost" size="sm" className="ml-auto h-7 px-2" onClick={() => openDrill(c.category)}>Düzenle</Button>
                      <Button variant="ghost" size="icon" className="size-7" onClick={() => clearCat(c.category)} aria-label="Seçimi temizle"><X className="size-3.5" /></Button>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" className="w-full" onClick={() => openDrill(c.category)}><SlidersHorizontal className="size-3.5" /> Ayıkla ve seç</Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
          {cats.length === 0 && !catBusy && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">Kategori bulunamadı.</p>}
        </div>
      )}

      {allSelectedIds.length > 0 && (
        <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 backdrop-blur">
          <div className="text-sm">
            <span className="font-medium text-primary">{selectedCatCount} kategori · {allSelectedIds.length} ürün</span>
            <span className="text-muted-foreground"> seçili — kategori ağacı + markalar tek tuşla kurulur</span>
          </div>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelByCat({})}>Tümünü temizle</Button>
          <Button onClick={() => setBuildOpen(true)}><Store className="size-4" /> Vitrini kur</Button>
        </div>
      )}

      {/* Ayıklama modalı */}
      <Modal open={!!drillCat} onClose={() => setDrillCat(null)} title={drillCat ?? "Ürün ayıklama"} className="sm:max-w-3xl">
        {drillCat && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm"><span className="font-medium text-primary">{drillSel.size}</span> / {drillRows.length} seçili{drillTotal > drillRows.length ? ` (en iyi ${drillRows.length} gösteriliyor)` : ""}</span>
              <div className="ml-auto flex items-center gap-1.5">
                <Label className="text-xs text-muted-foreground">En iyi</Label>
                <Input type="number" value={topN} onChange={(e) => setTopN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") applyTopN(); }} className="h-8 w-20" placeholder={String(drillSel.size || drillRows.length)} />
                <Button variant="outline" size="sm" className="h-8" onClick={applyTopN}>Al</Button>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={selectQuality}>Kaliteli olanlar</Button>
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => selectTopN(drillRows.length)}>Tümü</Button>
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={selectNone}>Hiçbiri</Button>
            </div>
            {drillBusy ? (
              <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>
            ) : (
              <div className="max-h-[52vh] divide-y overflow-y-auto rounded-md border">
                {drillRows.map((p) => {
                  const on = drillSel.has(p.id); const weak = !isQuality(p); const img = p.images?.[0];
                  return (
                    <button key={p.id} type="button" onClick={() => toggleRow(p.id)}
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/50 ${!on ? "opacity-55" : ""}`}>
                      {img
                        ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="" className="size-9 shrink-0 rounded object-cover" />
                        : <div className="flex size-9 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{p.name ?? p.matchValue}</p>
                        <p className={`truncate text-[11px] ${weak ? "text-amber-600" : "text-muted-foreground"}`}>
                          skor {p.score ?? 0} · {p.priceConverted ? fmtTRY(p.priceConverted) : "fiyat yok"} · stok {p.stock ?? 0}{weak ? " · zayıf" : ""}
                        </p>
                      </div>
                      <span className={`flex size-5 shrink-0 items-center justify-center rounded border ${on ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}>{on && <Check className="size-3.5" />}</span>
                    </button>
                  );
                })}
                {drillRows.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Bu kategoride uygun ürün yok.</p>}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t pt-3">
              <Button variant="outline" onClick={() => setDrillCat(null)}>Vazgeç</Button>
              <Button onClick={confirmDrill}><Check className="size-4" /> Seçimi onayla ({drillSel.size})</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Kurulum modalı — birikmiş tüm ürünler */}
      <Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="Vitrini kur">
        {buildOpen && <BuildStoreModal ids={allSelectedIds} margin={applied.margin} onClose={() => setBuildOpen(false)} onDone={() => { setBuildOpen(false); setSelByCat({}); void loadCats(); }} />}
      </Modal>
    </div>
  );
}
