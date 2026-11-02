"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { MscRow, MscFilters, MscFacets } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { computeMscPricing, fmtTRY, type MarginType } from "@/lib/msc/pricing";
import { fetchMscPage, fetchMscIdsAll } from "../msc/actions";
import { MscFilterPanel, EMPTY, toFilters, type Draft } from "../msc/MscFilterPanel";

const num = (v: string | null | undefined) => parseFloat(v ?? "") || 0;
const fmtDate = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");
const fmtVat = (v: string | null | undefined) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? `%${n}` : "—"; };
const mscPricing = (r: MscRow) => computeMscPricing({
  listPrice: num(r.listPrice), fxRate: num(r.fxRate) || 1,
  discounts: [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map(num),
  supplierMargin: num(r.supplierMargin), marginValue: num(r.marginValue),
  marginType: r.marginType as MarginType, vatRate: num(r.vatRate), extraShipping: num(r.extraShipping),
});

/** Sol panel ürün tarayıcı: bir MSC alt-kümesini (baseFilter) server-paged listeler + kendi filtreleri +
 *  çoklu seçim (→ sağ panele) + satıra tık = incele (detay popup). */
export function ProductBrowser({ baseFilter, facets, onSelectionChange, onInspect }: {
  baseFilter: MscFilters;
  facets: MscFacets;
  onSelectionChange: (ids: string[]) => void;
  onInspect: (row: MscRow) => void;
}) {
  // Filtreler: İşlem Bekleyenler / Yayınlanan Ürünler sayfalarıyla AYNI panel (MscFilterPanel) + konsola özel ekler
  // (kaynak, feed, tedarikçisiz, iskontolu). Taslak → "Uygula" ile uygulanır.
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [applied, setApplied] = useState<MscFilters>({});
  const [reloadKey, setReloadKey] = useState(0);

  const eff = useMemo<MscFilters>(() => ({ ...applied, ...baseFilter }), [applied, baseFilter]);
  const activeCount = useMemo(() => Object.values(applied).filter((v) => v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length)).length, [applied]);

  const applyDraft = (d: Draft) => { setDraft(d); setApplied(toFilters(d)); setReloadKey((k) => k + 1); };
  const apply = () => applyDraft(draft);
  const clear = () => applyDraft(EMPTY);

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
    {
      id: "source", header: "Kaynak", enableSorting: false,
      cell: ({ row }) => {
        const r = row.original;
        const isFeed = !!(r.feedId || r.sourceFeedProductId);
        return (
          <span className="flex flex-col items-start gap-0.5">
            <Badge variant={isFeed ? "secondary" : "outline"} className="text-[10px]">{isFeed ? "Feed" : "Manuel"}</Badge>
            {!r.supplierId && <span className="text-[9px] font-medium text-amber-600 dark:text-amber-400">tedarikçisiz</span>}
          </span>
        );
      },
    },
    { accessorKey: "category", header: "Kategori", cell: ({ getValue }) => <span className="line-clamp-1 max-w-[180px] text-xs text-muted-foreground">{(getValue() as string) || "—"}</span> },
    { id: "barcode", header: "Barkod", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">{row.original.barcode || "—"}</span> },
    { id: "modelNo", header: "Model No", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.modelNo || "—"}</span> },
    { id: "unit", header: "Birim", enableSorting: false, cell: ({ row }) => <span className="text-xs">{row.original.unit || "—"}</span> },
    { id: "vat", header: "KDV", enableSorting: false, cell: ({ row }) => <span className="text-xs">{fmtVat(row.original.vatRate)}</span> },
    { id: "cost", header: "Maliyet (KDV hariç TL)", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtTRY(mscPricing(row.original).netCostTRY)}</span> },
    {
      id: "price", header: "Satış (KDV dahil)", enableSorting: false,
      cell: ({ row }) => <span className="whitespace-nowrap text-sm font-semibold">{fmtTRY(mscPricing(row.original).saleIncVatTRY)}</span>,
    },
    {
      id: "profit", header: "Kâr", enableSorting: false,
      cell: ({ row }) => { const p = mscPricing(row.original); return <span className={`whitespace-nowrap text-xs ${p.netProfitTRY >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>{fmtTRY(p.netProfitTRY)} <span className="text-muted-foreground">%{Math.round(p.netProfitPct)}</span></span>; },
    },
    { accessorKey: "stock", header: "Stok", size: 70, cell: ({ getValue }) => { const s = (getValue() as number) ?? 0; return <Badge variant={s > 0 ? "secondary" : "destructive"}>{s}</Badge>; } },
    { id: "createdAt", header: "Oluşturulma", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(row.original.createdAt)}</span> },
  ], [onInspect]);

  const filtersSlot = (
    <MscFilterPanel draft={draft} setDraft={setDraft} applyDraft={applyDraft} facets={facets} eff={eff}
      pending={baseFilter.sold === "no"} sold={baseFilter.sold === "yes"} baseFilter={baseFilter} extras />
  );

  return (
    <DataGrid<MscRow>
      columns={columns}
      fetcher={(q: DataGridQuery) => fetchMscPage(q, eff)}
      getRowId={(r) => r.id}
      enableSelection
      enableColumnToggle
      defaultColumnVisibility={{ barcode: false, modelNo: false, unit: false, vat: false, cost: false, profit: false, createdAt: false }}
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
