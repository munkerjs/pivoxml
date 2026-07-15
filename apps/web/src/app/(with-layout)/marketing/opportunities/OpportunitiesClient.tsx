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
import { Store, Info, ChevronLeft, HelpCircle } from "lucide-react";
import { ScoreWeightsPanel } from "./ScoreWeightsPanel";
import { BuildStoreModal } from "./BuildStoreModal";
import { fetchOpportunityCategories, fetchPotentialProducts, type Margin } from "./actions";

const fmtTRY = (v: number | string) => `₺ ${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;
const scoreBadge = (s: number) => {
  const v: "success" | "secondary" | "outline" = s >= 70 ? "success" : s >= 40 ? "secondary" : "outline";
  return <Badge variant={v}>{s}</Badge>;
};

export function OpportunitiesClient({ initialWeights }: { initialWeights: OpportunityWeights }) {
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const [minCount, setMinCount] = React.useState("");
  const margin: Margin = React.useMemo(() => ({ type: mType, value: Number(mValue) || 0 }), [mType, mValue]);
  const [weights, setWeights] = React.useState(initialWeights);
  const [selectedCat, setSelectedCat] = React.useState<string | null>(null);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [reloadKey, setReloadKey] = React.useState(0);       // ürün grid'i (Layer 2)
  const [catReloadKey, setCatReloadKey] = React.useState(0); // kategori grid'i (Layer 1)
  const [buildOpen, setBuildOpen] = React.useState(false);

  const drill = (cat: string) => { setSelectedCat(cat); setSelIds([]); setReloadKey((k) => k + 1); };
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

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Hedef Marj Tipi</Label>
            <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
          </div>
          <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-28" /></div>
          <div className="space-y-1"><Label>Minimum Ürün Sayısı</Label><Input type="number" min={0} value={minCount} onChange={(e) => setMinCount(e.target.value)} className="w-36" placeholder="hepsi" /></div>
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
            fetcher={(q: DataGridQuery) => fetchOpportunityCategories({ pageIndex: q.pageIndex, pageSize: q.pageSize, margin, minCount: Number(minCount) || 0, sort: q.sorting[0], search: q.globalFilter || undefined })}
            getRowId={(r) => r.category}
            reloadKey={catReloadKey}
            defaultSort={[{ id: "avgScore", desc: true }]}
            searchPlaceholder="Kategori ara"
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
              fetcher={(q: DataGridQuery) => fetchPotentialProducts({ pageIndex: q.pageIndex, pageSize: q.pageSize, margin, category: selectedCat!, search: q.globalFilter || undefined })}
              getRowId={(r) => r.id}
              enableSelection
              onSelectionChange={setSelIds}
              reloadKey={reloadKey}
              searchPlaceholder="Ürün adı ara"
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
