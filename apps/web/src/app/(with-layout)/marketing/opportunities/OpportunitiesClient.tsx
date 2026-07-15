"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { OpportunityCategory, OpportunityWeights, PotentialProductRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Store, Info, ChevronLeft, HelpCircle } from "lucide-react";
import { ScoreWeightsPanel } from "./ScoreWeightsPanel";
import { BuildStoreModal } from "./BuildStoreModal";
import {
  fetchOpportunityCategories, fetchOpportunityCategoryBounds, fetchPotentialProducts, fetchPotentialProductFacets,
  type Margin, type CategoryFilters, type ProductFilters,
} from "./actions";

const fmtTRY = (v: number | string) => `₺ ${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;
const scoreBadge = (s: number) => {
  const v: "success" | "secondary" | "outline" = s >= 70 ? "success" : s >= 40 ? "secondary" : "outline";
  return <Badge variant={v}>{s}</Badge>;
};
const numOrU = (v: string) => (v.trim() === "" ? undefined : Number(v));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

/** Slider (progressbar) + min/max girişli aralık alanı. max<=min ise yalnız girişler gösterilir. */
function RangeField({ label, lo, hi, min, max, onLo, onHi, suffix = "" }: {
  label: string; lo: string; hi: string; min: number; max: number; onLo: (v: string) => void; onHi: (v: string) => void; suffix?: string;
}) {
  const nLo = lo.trim() === "" ? min : Number(lo);
  const nHi = hi.trim() === "" ? max : Number(hi);
  return (
    <Field label={label}>
      <div className="space-y-2">
        {max > min && (
          <>
            <RangeSlider min={min} max={max} value={[clamp(nLo, min, max), clamp(nHi, min, max)]}
              onChange={([l, h]: [number, number]) => { onLo(l <= min ? "" : String(l)); onHi(h >= max ? "" : String(h)); }} />
            <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums"><span>{nLo}{suffix}</span><span>{nHi}{suffix}</span></div>
          </>
        )}
        <div className="flex items-center gap-2">
          <Input type="number" placeholder="min" value={lo} onChange={(e) => onLo(e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input type="number" placeholder="max" value={hi} onChange={(e) => onHi(e.target.value)} />
        </div>
      </div>
    </Field>
  );
}

interface CatDraft { pcMin: string; pcMax: string; scoreMin: string; scoreMax: string; dqMin: string; dqMax: string; profitMin: string; profitMax: string }
const CAT_EMPTY: CatDraft = { pcMin: "", pcMax: "", scoreMin: "", scoreMax: "", dqMin: "", dqMax: "", profitMin: "", profitMax: "" };
function toCatFilters(d: CatDraft): CategoryFilters {
  return {
    productCountMin: numOrU(d.pcMin), productCountMax: numOrU(d.pcMax),
    scoreMin: numOrU(d.scoreMin), scoreMax: numOrU(d.scoreMax),
    dataQualityMin: numOrU(d.dqMin), dataQualityMax: numOrU(d.dqMax),
    profitMin: numOrU(d.profitMin), profitMax: numOrU(d.profitMax),
  };
}

interface ProdDraft { name: string; onlyWithImages: boolean; brand: string; priceMin: string; priceMax: string; stockMin: string; stockMax: string; scoreMin: string; scoreMax: string }
const PROD_EMPTY: ProdDraft = { name: "", onlyWithImages: false, brand: "", priceMin: "", priceMax: "", stockMin: "", stockMax: "", scoreMin: "", scoreMax: "" };
function toProdFilters(d: ProdDraft): ProductFilters {
  return {
    imageFilter: d.onlyWithImages ? "with" : undefined, brand: d.brand || undefined,
    priceMin: numOrU(d.priceMin), priceMax: numOrU(d.priceMax),
    stockMin: numOrU(d.stockMin), stockMax: numOrU(d.stockMax),
    scoreMin: numOrU(d.scoreMin), scoreMax: numOrU(d.scoreMax),
  };
}
const countActive = (o: object) => Object.values(o).filter((v) => v !== undefined && v !== "" && v !== false).length;

export function OpportunitiesClient({ initialWeights }: { initialWeights: OpportunityWeights }) {
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const margin: Margin = React.useMemo(() => ({ type: mType, value: Number(mValue) || 0 }), [mType, mValue]);
  const [weights, setWeights] = React.useState(initialWeights);
  const [selectedCat, setSelectedCat] = React.useState<string | null>(null);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [catReloadKey, setCatReloadKey] = React.useState(0);
  const [buildOpen, setBuildOpen] = React.useState(false);

  // Kategori filtreleri (Layer 1)
  const [catDraft, setCatDraft] = React.useState<CatDraft>(CAT_EMPTY);
  const [catFilters, setCatFilters] = React.useState<CategoryFilters>({});
  const [catBounds, setCatBounds] = React.useState({ productCountMax: 0, profitMax: 0 });
  React.useEffect(() => { fetchOpportunityCategoryBounds(margin).then(setCatBounds); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [catReloadKey]);
  const setCat = <K extends keyof CatDraft>(k: K, v: CatDraft[K]) => setCatDraft((d) => ({ ...d, [k]: v }));
  const applyCat = () => { setCatFilters(toCatFilters(catDraft)); setCatReloadKey((k) => k + 1); };
  const clearCat = () => { setCatDraft(CAT_EMPTY); setCatFilters({}); setCatReloadKey((k) => k + 1); };

  // Ürün filtreleri (Layer 2)
  const [prodDraft, setProdDraft] = React.useState<ProdDraft>(PROD_EMPTY);
  const [prodFilters, setProdFilters] = React.useState<ProductFilters>({});
  const [prodName, setProdName] = React.useState("");
  const [facets, setFacets] = React.useState<{ brands: string[]; priceBounds: { min: number; max: number }; stockBounds: { min: number; max: number } }>({ brands: [], priceBounds: { min: 0, max: 0 }, stockBounds: { min: 0, max: 0 } });
  React.useEffect(() => { if (selectedCat) fetchPotentialProductFacets(selectedCat).then(setFacets); }, [selectedCat]);
  const setProd = <K extends keyof ProdDraft>(k: K, v: ProdDraft[K]) => setProdDraft((d) => ({ ...d, [k]: v }));
  const applyProd = () => { setProdFilters(toProdFilters(prodDraft)); setProdName(prodDraft.name.trim()); setReloadKey((k) => k + 1); };
  const clearProd = () => { setProdDraft(PROD_EMPTY); setProdFilters({}); setProdName(""); setReloadKey((k) => k + 1); };

  const drill = (cat: string) => { setSelectedCat(cat); setSelIds([]); setProdDraft(PROD_EMPTY); setProdFilters({}); setProdName(""); setReloadKey((k) => k + 1); };
  const onWeightsSaved = (w: OpportunityWeights) => { setWeights(w); setCatReloadKey((k) => k + 1); };

  const catColumns = React.useMemo<ColumnDef<OpportunityCategory, unknown>[]>(() => [
    { accessorKey: "category", header: "Kategori", cell: ({ row }) => (
      <button type="button" onClick={() => drill(row.original.category)} className="block max-w-[280px] truncate text-left font-medium text-primary hover:underline">{row.original.category}</button>
    ) },
    { accessorKey: "productCount", header: "Ürün Sayısı", cell: ({ getValue }) => (getValue() as number).toLocaleString("tr-TR") },
    { accessorKey: "avgScore", header: "Skor", cell: ({ getValue }) => scoreBadge(getValue() as number) },
    { accessorKey: "avgDataQuality", header: "Veri Kalitesi", cell: ({ getValue }) => `%${getValue() as number}` },
    { accessorKey: "potentialProfit", header: "Potansiyel Kâr", cell: ({ row }) => <span className="font-medium text-emerald-600">{fmtTRY(row.original.potentialProfit)}</span> },
  ], []);

  const prodColumns = React.useMemo<ColumnDef<PotentialProductRow, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
      const img = row.original.images?.[0];
      // eslint-disable-next-line @next/next/no-img-element
      return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />;
    } },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <span className="block max-w-[240px] truncate font-medium">{row.original.name ?? row.original.matchValue}</span> },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "priceConverted", header: "Fiyat (₺)", cell: ({ row }) => row.original.priceConverted ? fmtTRY(row.original.priceConverted) : "—" },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { accessorKey: "score", header: "Skor", cell: ({ getValue }) => scoreBadge(getValue() as number) },
  ], []);

  const catFiltersSlot = (
    <div className="space-y-3">
      <RangeField label="Ürün Sayısı" lo={catDraft.pcMin} hi={catDraft.pcMax} min={0} max={catBounds.productCountMax} onLo={(v) => setCat("pcMin", v)} onHi={(v) => setCat("pcMax", v)} />
      <RangeField label="Skor" lo={catDraft.scoreMin} hi={catDraft.scoreMax} min={0} max={100} onLo={(v) => setCat("scoreMin", v)} onHi={(v) => setCat("scoreMax", v)} />
      <RangeField label="Veri Kalitesi (%)" lo={catDraft.dqMin} hi={catDraft.dqMax} min={0} max={100} onLo={(v) => setCat("dqMin", v)} onHi={(v) => setCat("dqMax", v)} suffix="%" />
      <RangeField label="Potansiyel Kâr (₺)" lo={catDraft.profitMin} hi={catDraft.profitMax} min={0} max={catBounds.profitMax} onLo={(v) => setCat("profitMin", v)} onHi={(v) => setCat("profitMax", v)} />
    </div>
  );

  const prodFiltersSlot = (
    <div className="space-y-3">
      <Field label="Ürün Adı"><Input value={prodDraft.name} onChange={(e) => setProd("name", e.target.value)} /></Field>
      <Field label="Sadece Görselli Ürünler"><SearchSelect value={prodDraft.onlyWithImages ? "1" : ""} onChange={(v) => setProd("onlyWithImages", v === "1")} options={[{ value: "1", label: "Sadece görselli" }]} allLabel="Tümü" /></Field>
      <Field label="Marka"><SearchSelect value={prodDraft.brand} onChange={(v) => setProd("brand", v)} options={facets.brands.map((b) => ({ value: b, label: b }))} allLabel="Tümü" /></Field>
      <RangeField label="Fiyat Aralığı (₺)" lo={prodDraft.priceMin} hi={prodDraft.priceMax} min={facets.priceBounds.min} max={facets.priceBounds.max} onLo={(v) => setProd("priceMin", v)} onHi={(v) => setProd("priceMax", v)} />
      <RangeField label="Stok Sayısı" lo={prodDraft.stockMin} hi={prodDraft.stockMax} min={facets.stockBounds.min} max={facets.stockBounds.max} onLo={(v) => setProd("stockMin", v)} onHi={(v) => setProd("stockMax", v)} />
      <RangeField label="Skor" lo={prodDraft.scoreMin} hi={prodDraft.scoreMax} min={0} max={100} onLo={(v) => setProd("scoreMin", v)} onHi={(v) => setProd("scoreMax", v)} />
    </div>
  );

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Hedef Marj Tipi</Label>
            <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
          </div>
          <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-28" /></div>
          <Button variant="outline" onClick={() => setCatReloadKey((k) => k + 1)}>Uygula</Button>
        </div>
        <ScoreWeightsPanel initial={weights} onSaved={onWeightsSaved} />
        <div className="flex items-start gap-1.5 text-xs text-muted-foreground"
          title={`Potansiyel kâr = bu kategorideki her ürünün (₺ fiyatı × hedef marj oranı) toplamı.\nÖr. hedef marj %${mType === "percent" ? mValue : "…"} ise: Σ (dönüştürülmüş ₺ fiyat × marj).\nBu birim-başı potansiyel kârdır — garanti satış/ciro değildir.`}>
          <HelpCircle className="mt-0.5 size-3.5 shrink-0" />
          <span><strong>Potansiyel kâr nasıl hesaplanır?</strong> Kategorideki her ürünün (₺ fiyatı × hedef marj oranı) toplamıdır — birim-başı potansiyel kâr, garanti satış/ciro değildir.</span>
        </div>
      </CardContent></Card>

      {!selectedCat ? (
        <Card><CardContent>
          <DataGrid<OpportunityCategory>
            columns={catColumns}
            fetcher={(q: DataGridQuery) => fetchOpportunityCategories({ pageIndex: q.pageIndex, pageSize: q.pageSize, margin, sort: q.sorting[0], search: q.globalFilter || undefined, filters: catFilters })}
            getRowId={(r) => r.category}
            reloadKey={catReloadKey}
            defaultSort={[{ id: "avgScore", desc: true }]}
            searchPlaceholder="Kategori ara"
            filtersSlot={catFiltersSlot}
            onApplyFilters={applyCat}
            onClearFilters={clearCat}
            activeFilterCount={countActive(catFilters)}
            onRowDoubleClick={(r) => drill(r.category)}
          />
        </CardContent></Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelectedCat(null)}><ChevronLeft className="size-4" /> Kategoriler</Button>
            <span className="text-sm font-medium">{selectedCat}</span>
          </div>
          <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
            <Info className="mt-0.5 size-4 shrink-0" /> Projeksiyon <strong>birim-başı potansiyel kâr</strong>dır; garanti satış/ciro değildir. Gerçek pazar fiyatı ileride barkodla eklenecek.
          </div>
          {selIds.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
              <span className="text-sm font-medium"><span className="text-primary">{selIds.length}</span> ürün seçildi</span>
              <Button size="sm" onClick={() => setBuildOpen(true)}><Store className="size-4" /> Mağaza Kur ({selIds.length})</Button>
            </div>
          )}
          <Card><CardContent>
            <DataGrid<PotentialProductRow>
              columns={prodColumns}
              fetcher={(q: DataGridQuery) => fetchPotentialProducts({ pageIndex: q.pageIndex, pageSize: q.pageSize, margin, category: selectedCat!, search: prodName || undefined, sort: q.sorting[0], filters: prodFilters })}
              getRowId={(r) => r.id}
              hideSearch
              enableSelection
              onSelectionChange={setSelIds}
              reloadKey={reloadKey}
              filtersSlot={prodFiltersSlot}
              onApplyFilters={applyProd}
              onClearFilters={clearProd}
              activeFilterCount={countActive({ ...prodFilters, name: prodName })}
            />
          </CardContent></Card>
        </div>
      )}

      <Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="Mağaza Kur">
        {buildOpen && <BuildStoreModal ids={selIds} margin={margin} onClose={() => setBuildOpen(false)} onDone={() => { setBuildOpen(false); setSelIds([]); setReloadKey((k) => k + 1); }} />}
      </Modal>
    </div>
  );
}
