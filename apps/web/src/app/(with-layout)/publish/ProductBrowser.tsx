"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow, MscFilters, MscFacets } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { fetchMscPage, fetchMscIdsAll } from "../msc/actions";

const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;

/** Sol panel ürün tarayıcı: bir MSC alt-kümesini (baseFilter) server-paged listeler + kendi filtreleri +
 *  çoklu seçim (→ sağ panele) + satıra tık = incele (detay popup). */
export function ProductBrowser({ baseFilter, facets, onSelectionChange, onInspect }: {
  baseFilter: MscFilters;
  facets: MscFacets;
  onSelectionChange: (ids: string[]) => void;
  onInspect: (row: MscRow) => void;
}) {
  // Bu tarayıcıya özel (baseFilter ÜSTÜNE) filtreler.
  const [dName, setDName] = useState("");
  const [dSku, setDSku] = useState("");
  const [dCategory, setDCategory] = useState("");
  const [dBarcode, setDBarcode] = useState("");
  const [dBrand, setDBrand] = useState("");       // marka (facet — selectbox)
  const [dSupplier, setDSupplier] = useState(""); // tedarikçi (facet)
  const [dFeed, setDFeed] = useState("");         // feed (facet — tedarikçiye göre daralır)
  const [dVat, setDVat] = useState("");           // KDV oranı (facet)
  const [dUnit, setDUnit] = useState("");         // stok birimi (facet)
  const [noImages, setNoImages] = useState(false);
  const [noStock, setNoStock] = useState(false);
  const [noCategory, setNoCategory] = useState(false);
  const [applied, setApplied] = useState<MscFilters>({});
  const [reloadKey, setReloadKey] = useState(0);

  const brandOpts = useMemo(() => facets.brands.map((b) => ({ value: b, label: b })), [facets.brands]);
  const supplierOpts = useMemo(() => facets.suppliers.map((s) => ({ value: s.id, label: s.name })), [facets.suppliers]);
  // Feed seçenekleri: tedarikçi seçiliyse yalnız o tedarikçinin feed'leri, değilse tümü.
  const feedOpts = useMemo(() => facets.feeds.filter((f) => !dSupplier || f.supplierId === dSupplier).map((f) => ({ value: f.id, label: f.name })), [facets.feeds, dSupplier]);
  const vatOpts = useMemo(() => facets.vats.map((v) => ({ value: v, label: `%${v}` })), [facets.vats]);
  const unitOpts = useMemo(() => facets.units.map((u) => ({ value: u, label: u })), [facets.units]);

  const eff = useMemo<MscFilters>(() => ({ ...applied, ...baseFilter }), [applied, baseFilter]);
  const activeCount = useMemo(() => Object.values(applied).filter((v) => v !== undefined && v !== "" && v !== false).length, [applied]);

  const buildFilters = (): MscFilters => ({
    ...(dName.trim() ? { name: dName.trim() } : {}),
    ...(dSku.trim() ? { sku: dSku.trim() } : {}),
    ...(dCategory.trim() ? { category: dCategory.trim() } : {}),
    ...(dBarcode.trim() ? { barcode: dBarcode.trim() } : {}),
    ...(dBrand ? { brand: dBrand } : {}),
    ...(dSupplier ? { supplierId: dSupplier } : {}),
    ...(dFeed ? { feedId: dFeed } : {}),
    ...(dVat ? { vat: dVat } : {}),
    ...(dUnit ? { unit: dUnit } : {}),
    ...(noImages ? { noImages: true } : {}),
    ...(noStock ? { noStock: true } : {}),
    ...(noCategory ? { noCategory: true } : {}),
  });
  const apply = () => { setApplied(buildFilters()); setReloadKey((k) => k + 1); };
  const clear = () => {
    setDName(""); setDSku(""); setDCategory(""); setDBarcode(""); setDBrand(""); setDSupplier(""); setDFeed(""); setDVat(""); setDUnit("");
    setNoImages(false); setNoStock(false); setNoCategory(false);
    setApplied({}); setReloadKey((k) => k + 1);
  };

  const columns = useMemo<ColumnDef<MscRow, unknown>[]>(() => [
    {
      id: "image", header: "", size: 56, enableSorting: false,
      cell: ({ row }) => {
        const img = row.original.images?.[0];
        return (
          <button type="button" onClick={() => onInspect(row.original)} title="İncele"
            className="block size-11 overflow-hidden rounded border bg-muted transition hover:ring-2 hover:ring-ring/40">
            {img
              ? <img src={img} alt="" className="size-full object-cover" loading="lazy" />
              : <span className="flex size-full items-center justify-center text-[9px] text-muted-foreground">görsel<br />yok</span>}
          </button>
        );
      },
    },
    {
      accessorKey: "name", header: "Ürün Adı",
      cell: ({ row }) => (
        <button type="button" onClick={() => onInspect(row.original)} className="max-w-[280px] text-left hover:underline">
          <span className="line-clamp-2 text-sm font-medium">{row.original.name || "—"}</span>
        </button>
      ),
    },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{(getValue() as string) || "—"}</span> },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => <span className="whitespace-nowrap text-sm">{(getValue() as string) || "—"}</span> },
    { accessorKey: "category", header: "Kategori", cell: ({ getValue }) => <span className="line-clamp-1 max-w-[180px] text-xs text-muted-foreground">{(getValue() as string) || "—"}</span> },
    {
      id: "price", header: "Satış (KDV dahil)", enableSorting: false,
      cell: ({ row }) => {
        const r = row.original;
        const p = computeMscPricing({
          listPrice: num(r.listPrice), fxRate: num(r.fxRate) || 1,
          discounts: [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map(num),
          supplierMargin: num(r.supplierMargin), marginValue: num(r.marginValue),
          marginType: r.marginType as MarginType, vatRate: num(r.vatRate), extraShipping: num(r.extraShipping),
        });
        return <span className="whitespace-nowrap text-sm font-semibold">{fmtTRY(p.saleIncVatTRY)}</span>;
      },
    },
    { accessorKey: "stock", header: "Stok", size: 70, cell: ({ getValue }) => { const s = (getValue() as number) ?? 0; return <Badge variant={s > 0 ? "secondary" : "destructive"}>{s}</Badge>; } },
  ], [onInspect]);

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Marka</Label>
        <SearchSelect value={dBrand} onChange={setDBrand} options={brandOpts} allLabel="Tüm markalar" placeholder="Marka seç" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Tedarikçi</Label>
          <SearchSelect value={dSupplier} onChange={(v) => { setDSupplier(v); setDFeed(""); }} options={supplierOpts} allLabel="Tüm tedarikçiler" placeholder="Tedarikçi" />
        </div>
        <div className="space-y-1.5"><Label>Feed{dSupplier ? "" : " (tümü)"}</Label>
          <SearchSelect value={dFeed} onChange={setDFeed} options={feedOpts} allLabel="Tüm feed'ler" placeholder="Feed seç" />
        </div>
      </div>
      <div className="space-y-1.5"><Label>Stok Birimi</Label>
        <SearchSelect value={dUnit} onChange={setDUnit} options={unitOpts} allLabel="Tüm birimler" placeholder="Birim" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>KDV Oranı</Label>
          <SearchSelect value={dVat} onChange={setDVat} options={vatOpts} allLabel="Tüm oranlar" placeholder="KDV" />
        </div>
        <div className="space-y-1.5"><Label>Ürün Adı</Label><Input value={dName} onChange={(e) => setDName(e.target.value)} placeholder="ör. kalem" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Stok Kodu</Label><Input value={dSku} onChange={(e) => setDSku(e.target.value)} placeholder="SKU" /></div>
        <div className="space-y-1.5"><Label>Barkod</Label><Input value={dBarcode} onChange={(e) => setDBarcode(e.target.value)} placeholder="GTIN" /></div>
      </div>
      <div className="space-y-1.5"><Label>Kategori</Label><Input value={dCategory} onChange={(e) => setDCategory(e.target.value)} placeholder="Kategori adı" /></div>
      <div className="space-y-2 rounded-md border p-3">
        <label className="flex items-center justify-between text-sm"><span>Resimsiz ürünler</span><Switch checked={noImages} onCheckedChange={setNoImages} /></label>
        <label className="flex items-center justify-between text-sm"><span>Stoksuz ürünler</span><Switch checked={noStock} onCheckedChange={setNoStock} /></label>
        <label className="flex items-center justify-between text-sm"><span>Kategorisiz ürünler</span><Switch checked={noCategory} onCheckedChange={setNoCategory} /></label>
      </div>
    </div>
  );

  return (
    <DataGrid<MscRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchMscPage(q, eff)}
      getRowId={(r) => r.id}
      enableSelection
      onSelectionChange={onSelectionChange}
      onSelectAllMatching={(search) => fetchMscIdsAll(eff, search).then((r) => r.ids)}
      onRowDoubleClick={onInspect}
      reloadKey={reloadKey}
      searchPlaceholder="Ürün adında ara…"
      filtersSlot={filtersSlot}
      onApplyFilters={apply}
      onClearFilters={clear}
      activeFilterCount={activeCount}
    />
  );
}
