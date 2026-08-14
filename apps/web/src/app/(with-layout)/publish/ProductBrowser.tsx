"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow, MscFilters } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { fetchMscPage } from "../msc/actions";

const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;

/** Sol panel ürün tarayıcı: bir MSC alt-kümesini (baseFilter) server-paged listeler + kendi filtreleri +
 *  çoklu seçim (→ sağ panele) + satıra tık = incele (detay popup). */
export function ProductBrowser({ baseFilter, onSelectionChange, onInspect }: {
  baseFilter: MscFilters;
  onSelectionChange: (ids: string[]) => void;
  onInspect: (row: MscRow) => void;
}) {
  // Bu tarayıcıya özel (baseFilter ÜSTÜNE) filtreler.
  const [dName, setDName] = useState("");
  const [dSku, setDSku] = useState("");
  const [dCategory, setDCategory] = useState("");
  const [dBarcode, setDBarcode] = useState("");
  const [noImages, setNoImages] = useState(false);
  const [noStock, setNoStock] = useState(false);
  const [noCategory, setNoCategory] = useState(false);
  const [applied, setApplied] = useState<MscFilters>({});
  const [reloadKey, setReloadKey] = useState(0);

  const eff = useMemo<MscFilters>(() => ({ ...applied, ...baseFilter }), [applied, baseFilter]);
  const activeCount = useMemo(() => Object.values(applied).filter((v) => v !== undefined && v !== "" && v !== false).length, [applied]);

  const buildFilters = (): MscFilters => ({
    ...(dName.trim() ? { name: dName.trim() } : {}),
    ...(dSku.trim() ? { sku: dSku.trim() } : {}),
    ...(dCategory.trim() ? { category: dCategory.trim() } : {}),
    ...(dBarcode.trim() ? { barcode: dBarcode.trim() } : {}),
    ...(noImages ? { noImages: true } : {}),
    ...(noStock ? { noStock: true } : {}),
    ...(noCategory ? { noCategory: true } : {}),
  });
  const apply = () => { setApplied(buildFilters()); setReloadKey((k) => k + 1); };
  const clear = () => {
    setDName(""); setDSku(""); setDCategory(""); setDBarcode(""); setNoImages(false); setNoStock(false); setNoCategory(false);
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
      <div className="space-y-1.5"><Label>Ürün Adı</Label><Input value={dName} onChange={(e) => setDName(e.target.value)} placeholder="ör. kalem" /></div>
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
