"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { PotentialProductRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Modal } from "@/components/ui/Modal";
import { Store, ImageOff } from "lucide-react";
import { fetchPotentialProducts, fetchPotentialProductFacets, type Margin, type ProductFilters } from "../marketing/opportunities/actions";
import { BuildStoreModal } from "../marketing/opportunities/BuildStoreModal";
import { fetchPoolCategories } from "./actions";

const fmtTRY = (v: number | string) => `₺${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
const numOrU = (v: string) => (v.trim() === "" ? undefined : Number(v));

interface Draft { category: string; brand: string; onlyImage: boolean; priceMin: string; priceMax: string; stockMin: string; stockMax: string }
const EMPTY: Draft = { category: "", brand: "", onlyImage: false, priceMin: "", priceMax: "", stockMin: "", stockMax: "" };

export function AiAnalysisClient() {
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const margin: Margin = React.useMemo(() => ({ type: mType, value: Number(mValue) || 0 }), [mType, mValue]);

  const [draft, setDraft] = React.useState<Draft>(EMPTY);
  const [filters, setFilters] = React.useState<ProductFilters & { category?: string }>({});
  const [category, setCategory] = React.useState<string>("");
  const [reloadKey, setReloadKey] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [buildOpen, setBuildOpen] = React.useState(false);

  const [categories, setCategories] = React.useState<string[]>([]);
  const [facets, setFacets] = React.useState<{ brands: string[]; priceBounds: { min: number; max: number }; stockBounds: { min: number; max: number } }>({ brands: [], priceBounds: { min: 0, max: 0 }, stockBounds: { min: 0, max: 0 } });
  React.useEffect(() => { fetchPoolCategories().then(setCategories).catch(() => {}); }, []);
  React.useEffect(() => { fetchPotentialProductFacets(category || undefined).then(setFacets).catch(() => {}); }, [category]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = () => {
    setCategory(draft.category);
    setFilters({
      category: draft.category || undefined,
      brand: draft.brand || undefined,
      imageFilter: draft.onlyImage ? "with" : undefined,
      priceMin: numOrU(draft.priceMin), priceMax: numOrU(draft.priceMax),
      stockMin: numOrU(draft.stockMin), stockMax: numOrU(draft.stockMax),
    });
    setReloadKey((k) => k + 1);
  };
  const clear = () => { setDraft(EMPTY); setCategory(""); setFilters({}); setReloadKey((k) => k + 1); };
  const activeFilterCount = Object.values(filters).filter((v) => v !== undefined && v !== "").length;

  const columns = React.useMemo<ColumnDef<PotentialProductRow, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
      const img = row.original.images?.[0];
      // eslint-disable-next-line @next/next/no-img-element
      return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="flex size-10 items-center justify-center rounded bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>;
    } },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <span className="block max-w-[240px] truncate font-medium">{row.original.name ?? row.original.matchValue}</span> },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "category", header: "Kategori", cell: ({ getValue }) => <span className="block max-w-[200px] truncate text-muted-foreground">{(getValue() as string) || "—"}</span> },
    { accessorKey: "priceConverted", header: "Fiyat (₺)", cell: ({ row }) => row.original.priceConverted ? fmtTRY(row.original.priceConverted) : "—" },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
  ], []);

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Kategori</Label>
        <SearchSelect value={draft.category} onChange={(v) => set("category", v)} options={categories.map((c) => ({ value: c, label: c }))} allLabel="Tüm kategoriler" />
      </div>
      <div className="space-y-1.5"><Label>Marka</Label>
        <SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={facets.brands.map((b) => ({ value: b, label: b }))} allLabel="Tümü" />
      </div>
      <div className="space-y-1.5"><Label>Görsel</Label>
        <SearchSelect value={draft.onlyImage ? "1" : ""} onChange={(v) => set("onlyImage", v === "1")} options={[{ value: "1", label: "Sadece görselli" }]} allLabel="Tümü" />
      </div>
      <div className="space-y-1.5"><Label>Fiyat (₺)</Label>
        <div className="flex items-center gap-2"><Input type="number" placeholder="min" value={draft.priceMin} onChange={(e) => set("priceMin", e.target.value)} /><span className="text-muted-foreground">–</span><Input type="number" placeholder="max" value={draft.priceMax} onChange={(e) => set("priceMax", e.target.value)} /></div>
      </div>
      <div className="space-y-1.5"><Label>Stok</Label>
        <div className="flex items-center gap-2"><Input type="number" placeholder="min" value={draft.stockMin} onChange={(e) => set("stockMin", e.target.value)} /><span className="text-muted-foreground">–</span><Input type="number" placeholder="max" value={draft.stockMax} onChange={(e) => set("stockMax", e.target.value)} /></div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card><CardContent className="flex flex-wrap items-end gap-3 pt-6">
        <div className="space-y-1"><Label>Hedef Marj</Label>
          <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
        </div>
        <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-24" /></div>
        <p className="text-xs text-muted-foreground">Ürünleri filtrele, seç ve tek tuşla siteye kur — kategori ağacı + marka + vergi otomatik.</p>
      </CardContent></Card>

      {selIds.length > 0 && (
        <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 backdrop-blur">
          <span className="text-sm"><span className="font-medium text-primary">{selIds.length}</span> ürün seçili — kategori ağacı (mevcuda ekle/gerekirse genişlet) + marka + vergi otomatik</span>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Temizle</Button>
          <Button onClick={() => setBuildOpen(true)}><Store className="size-4" /> İşleme başla</Button>
        </div>
      )}

      <Card><CardContent>
        <DataGrid<PotentialProductRow>
          columns={columns}
          fetcher={(q: DataGridQuery) => fetchPotentialProducts({ pageIndex: q.pageIndex, pageSize: q.pageSize, margin, category: filters.category, search: q.globalFilter || undefined, sort: q.sorting[0], filters })}
          getRowId={(r) => r.id}
          enableSelection
          onSelectionChange={setSelIds}
          reloadKey={reloadKey}
          searchPlaceholder="Ürün ara"
          filtersSlot={filtersSlot}
          onApplyFilters={apply}
          onClearFilters={clear}
          activeFilterCount={activeFilterCount}
        />
      </CardContent></Card>

      <Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="İşleme başla — WooCommerce'ye aktar">
        {buildOpen && <BuildStoreModal ids={selIds} margin={margin} onClose={() => setBuildOpen(false)} onDone={() => { setBuildOpen(false); setSelIds([]); setReloadKey((k) => k + 1); }} />}
      </Modal>
    </div>
  );
}
