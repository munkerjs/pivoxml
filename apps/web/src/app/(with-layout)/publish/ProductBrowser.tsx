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
import { fetchMscPage, fetchMscIdsAll, fetchMscCategoryCounts } from "../msc/actions";
import { CategoryFilterField } from "@/components/Common/CategoryTreePicker";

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
  // Bu tarayıcıya özel (baseFilter ÜSTÜNE) filtreler.
  const [dName, setDName] = useState("");
  const [dSku, setDSku] = useState("");
  const [dCategory, setDCategory] = useState("");
  const [dCategoryPath, setDCategoryPath] = useState(""); // kategori ağacından seçilen dal ("A>B")
  const [dBarcode, setDBarcode] = useState("");
  const [dBrand, setDBrand] = useState("");       // marka (facet — selectbox)
  const [dSupplier, setDSupplier] = useState(""); // tedarikçi (facet)
  const [dFeed, setDFeed] = useState("");         // feed (facet — tedarikçiye göre daralır)
  const [dVat, setDVat] = useState("");           // KDV oranı (facet)
  const [dUnit, setDUnit] = useState("");         // stok birimi (facet)
  const [dModelNo, setDModelNo] = useState("");   // model no
  const [dCurrency, setDCurrency] = useState("");  // para birimi (facet)
  const [dPriceMin, setDPriceMin] = useState("");  // liste fiyatı aralığı
  const [dPriceMax, setDPriceMax] = useState("");
  const [dStockMin, setDStockMin] = useState("");  // stok aralığı
  const [dStockMax, setDStockMax] = useState("");
  const [noImages, setNoImages] = useState(false);
  const [noStock, setNoStock] = useState(false);
  const [noCategory, setNoCategory] = useState(false);
  const [noBarcode, setNoBarcode] = useState(false);
  const [noBrand, setNoBrand] = useState(false);
  const [noPrice, setNoPrice] = useState(false);
  const [noSku, setNoSku] = useState(false);
  const [noVat, setNoVat] = useState(false);
  const [hasDiscount, setHasDiscount] = useState(false);
  const [dSource, setDSource] = useState("");     // "" | "feed" | "manual" — ürün kaynağı
  const [noSupplier, setNoSupplier] = useState(false); // tedarikçisi belli olmayan
  const [applied, setApplied] = useState<MscFilters>({});
  const [reloadKey, setReloadKey] = useState(0);

  const brandOpts = useMemo(() => facets.brands.map((b) => ({ value: b, label: b })), [facets.brands]);
  const supplierOpts = useMemo(() => facets.suppliers.map((s) => ({ value: s.id, label: s.name })), [facets.suppliers]);
  // Feed seçenekleri: tedarikçi seçiliyse yalnız o tedarikçinin feed'leri, değilse tümü.
  const feedOpts = useMemo(() => facets.feeds.filter((f) => !dSupplier || f.supplierId === dSupplier).map((f) => ({ value: f.id, label: f.name })), [facets.feeds, dSupplier]);
  const vatOpts = useMemo(() => facets.vats.map((v) => ({ value: v, label: `%${v}` })), [facets.vats]);
  const unitOpts = useMemo(() => facets.units.map((u) => ({ value: u, label: u })), [facets.units]);
  const currencyOpts = useMemo(() => facets.currencies.map((cc) => ({ value: cc, label: cc })), [facets.currencies]);
  const sourceOpts = [{ value: "feed", label: "Feed'den (XML)" }, { value: "manual", label: "Manuel (elle açılmış)" }];

  const eff = useMemo<MscFilters>(() => ({ ...applied, ...baseFilter }), [applied, baseFilter]);
  const activeCount = useMemo(() => Object.values(applied).filter((v) => v !== undefined && v !== "" && v !== false).length, [applied]);

  const buildFilters = (): MscFilters => ({
    ...(dName.trim() ? { name: dName.trim() } : {}),
    ...(dSku.trim() ? { sku: dSku.trim() } : {}),
    ...(dCategory.trim() ? { category: dCategory.trim() } : {}),
    ...(dCategoryPath ? { categoryPath: dCategoryPath } : {}),
    ...(dBarcode.trim() ? { barcode: dBarcode.trim() } : {}),
    ...(dBrand ? { brand: dBrand } : {}),
    ...(dSupplier ? { supplierId: dSupplier } : {}),
    ...(dFeed ? { feedId: dFeed } : {}),
    ...(dVat ? { vat: dVat } : {}),
    ...(dUnit ? { unit: dUnit } : {}),
    ...(dModelNo.trim() ? { modelNo: dModelNo.trim() } : {}),
    ...(dCurrency ? { currency: dCurrency } : {}),
    ...(dPriceMin.trim() !== "" && Number.isFinite(+dPriceMin) ? { priceMin: +dPriceMin } : {}),
    ...(dPriceMax.trim() !== "" && Number.isFinite(+dPriceMax) ? { priceMax: +dPriceMax } : {}),
    ...(dStockMin.trim() !== "" && Number.isFinite(+dStockMin) ? { stockMin: +dStockMin } : {}),
    ...(dStockMax.trim() !== "" && Number.isFinite(+dStockMax) ? { stockMax: +dStockMax } : {}),
    ...(noImages ? { noImages: true } : {}),
    ...(noStock ? { noStock: true } : {}),
    ...(noCategory ? { noCategory: true } : {}),
    ...(noBarcode ? { noBarcode: true } : {}),
    ...(noBrand ? { noBrand: true } : {}),
    ...(noPrice ? { noPrice: true } : {}),
    ...(noSku ? { noSku: true } : {}),
    ...(noVat ? { noVat: true } : {}),
    ...(hasDiscount ? { hasDiscount: true } : {}),
    ...(dSource === "feed" || dSource === "manual" ? { source: dSource } : {}),
    ...(noSupplier ? { noSupplier: true } : {}),
  });
  const apply = () => { setApplied(buildFilters()); setReloadKey((k) => k + 1); };
  const clear = () => {
    setDName(""); setDSku(""); setDCategory(""); setDCategoryPath(""); setDBarcode(""); setDBrand(""); setDSupplier(""); setDFeed(""); setDVat(""); setDUnit("");
    setDModelNo(""); setDCurrency(""); setDPriceMin(""); setDPriceMax(""); setDStockMin(""); setDStockMax("");
    setNoImages(false); setNoStock(false); setNoCategory(false); setNoBarcode(false); setNoBrand(false); setNoPrice(false); setNoSku(false); setNoVat(false); setHasDiscount(false);
    setDSource(""); setNoSupplier(false);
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
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Kaynak</Label>
          <SearchSelect value={dSource} onChange={setDSource} options={sourceOpts} allLabel="Tümü (feed + manuel)" placeholder="Kaynak" />
        </div>
        <div className="space-y-1.5"><Label>Marka</Label>
          <SearchSelect value={dBrand} onChange={setDBrand} options={brandOpts} allLabel="Tüm markalar" placeholder="Marka seç" />
        </div>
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
      <div className="space-y-1.5"><Label>Kategori</Label>
        <CategoryFilterField text={dCategory} onText={setDCategory} placeholder="Kategori adı"
          path={dCategoryPath}
          onPath={(p) => {
            // Ağaçtan seçim anında uygulanır (diğer taslak alanlarıyla birlikte); metin araması seçimle temizlenir.
            const cp = p ?? "";
            setDCategoryPath(cp); if (p) setDCategory("");
            const f = buildFilters();
            delete f.categoryPath; if (p) delete f.category;
            setApplied({ ...f, ...(cp ? { categoryPath: cp } : {}) }); setReloadKey((k) => k + 1);
          }}
          load={() => fetchMscCategoryCounts(eff)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Model No</Label><Input value={dModelNo} onChange={(e) => setDModelNo(e.target.value)} placeholder="MPN" /></div>
        <div className="space-y-1.5"><Label>Para Birimi</Label>
          <SearchSelect value={dCurrency} onChange={setDCurrency} options={currencyOpts} allLabel="Tüm para birimleri" placeholder="Kur" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Liste Fiyatı (min–max)</Label>
          <div className="flex gap-1.5">
            <Input type="number" value={dPriceMin} onChange={(e) => setDPriceMin(e.target.value)} placeholder="min" />
            <Input type="number" value={dPriceMax} onChange={(e) => setDPriceMax(e.target.value)} placeholder="max" />
          </div>
        </div>
        <div className="space-y-1.5"><Label>Stok (min–max)</Label>
          <div className="flex gap-1.5">
            <Input type="number" value={dStockMin} onChange={(e) => setDStockMin(e.target.value)} placeholder="min" />
            <Input type="number" value={dStockMax} onChange={(e) => setDStockMax(e.target.value)} placeholder="max" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border p-3">
        <label className="flex items-center justify-between text-sm"><span>Resimsiz</span><Switch checked={noImages} onCheckedChange={setNoImages} /></label>
        <label className="flex items-center justify-between text-sm"><span>Stoksuz</span><Switch checked={noStock} onCheckedChange={setNoStock} /></label>
        <label className="flex items-center justify-between text-sm"><span>Kategorisiz</span><Switch checked={noCategory} onCheckedChange={setNoCategory} /></label>
        <label className="flex items-center justify-between text-sm"><span>Barkodsuz</span><Switch checked={noBarcode} onCheckedChange={setNoBarcode} /></label>
        <label className="flex items-center justify-between text-sm"><span>Markasız</span><Switch checked={noBrand} onCheckedChange={setNoBrand} /></label>
        <label className="flex items-center justify-between text-sm"><span>Fiyatsız</span><Switch checked={noPrice} onCheckedChange={setNoPrice} /></label>
        <label className="flex items-center justify-between text-sm"><span>SKU&apos;suz</span><Switch checked={noSku} onCheckedChange={setNoSku} /></label>
        <label className="flex items-center justify-between text-sm"><span>KDV&apos;siz</span><Switch checked={noVat} onCheckedChange={setNoVat} /></label>
        <label className="flex items-center justify-between text-sm"><span>İskontolu</span><Switch checked={hasDiscount} onCheckedChange={setHasDiscount} /></label>
        <label className="flex items-center justify-between text-sm"><span>Tedarikçisiz</span><Switch checked={noSupplier} onCheckedChange={setNoSupplier} /></label>
      </div>
    </div>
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
