"use client";
// Affiliate ürün seçici: Ürünler grid'inin süzgeçleriyle (sunucu taraflı) filtrele → tek tek / sayfa / eşleşen tümünü seç.
// Seçim üst bileşende tutulur (sayfalar arası korunur, önceden seçili gelebilir). Yeni Üret sihirbazı ve Yayınla penceresi kullanır.
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCheck, Loader2, PenLine } from "lucide-react";
import type { AffiliateListFacets, AffiliateProductFilters, AffiliateProductGridRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { affiliateKindOf, PLATFORM_LABEL } from "@/lib/affiliate/platformKind";
import { fetchAffiliateProductsPage, fetchAffiliateProductIds } from "../actions";
import { useGridFilters } from "../gridKit";
import { ProductFilterFields, EMPTY_PRODUCT_DRAFT, toProductFilters, type ProductDraft } from "./ProductFilterPanel";

export function AffiliateProductPicker({ facets, selected, onChange, base, storeKey, max, hide, toolbarExtra }: {
  facets: AffiliateListFacets | null;
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Her zaman uygulanan süzgeç (ör. teklifler hariç, bilgisi toplanmış). */
  base?: AffiliateProductFilters;
  storeKey: string;
  /** En çok seçim (aşınca "eşleşen tümünü seç" kırpar). */
  max?: number;
  hide?: (keyof ProductDraft)[];
  toolbarExtra?: React.ReactNode;
}) {
  const f = useGridFilters<ProductDraft>(storeKey, EMPTY_PRODUCT_DRAFT);
  const sel = React.useMemo(() => new Set(selected), [selected]);
  const [pageRows, setPageRows] = React.useState<AffiliateProductGridRow[]>([]);
  const [allBusy, setAllBusy] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const baseKey = JSON.stringify(base ?? {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eff = React.useMemo(() => ({ ...toProductFilters(f.applied), ...base }), [f.applied, baseKey]);
  // Sabit süzgeç değişince (ör. Yayınla'da site değişti) listeyi yenile.
  const firstBase = React.useRef(true);
  React.useEffect(() => { if (firstBase.current) { firstBase.current = false; return; } f.reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [baseKey]);
  const toggle = (id: string) => onChange(sel.has(id) ? selected.filter((x) => x !== id) : [...selected, id].slice(0, max ?? Infinity));
  const pageAll = pageRows.length > 0 && pageRows.every((r) => sel.has(r.id));

  const columns = React.useMemo<ColumnDef<AffiliateProductGridRow, unknown>[]>(() => [
    {
      id: "pick", enableHiding: false, enableSorting: false, size: 40, meta: { label: "Seç" },
      header: () => <input type="checkbox" aria-label="Sayfadakileri seç" checked={pageAll} onChange={() => {
        const ids = pageRows.map((r) => r.id);
        onChange(pageAll ? selected.filter((x) => !ids.includes(x)) : [...new Set([...selected, ...ids])].slice(0, max ?? Infinity));
      }} className="size-4 accent-primary" />,
      cell: ({ row }) => <input type="checkbox" aria-label={row.original.title} checked={sel.has(row.original.id)} onChange={() => toggle(row.original.id)} className="size-4 accent-primary" />,
    },
    {
      id: "title", header: "Ürün", enableSorting: true, enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <button type="button" onClick={() => toggle(r.id)} className="flex min-w-[220px] max-w-[420px] items-center gap-2 text-left">
          {r.image ? <img src={r.image} alt="" className="size-9 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-9 shrink-0 rounded border bg-muted" />}
          <span className="line-clamp-2 text-sm">{r.title || r.externalId}</span>
        </button>
      ),
    },
    { id: "platform", header: "Platform", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-xs">{PLATFORM_LABEL[affiliateKindOf(r.marketplace)]} · {r.marketplace}</span> },
    { id: "brand", header: "Marka", enableSorting: true, cell: ({ row: { original: r } }) => r.brandName ?? <span className="text-muted-foreground">—</span> },
    { id: "category", header: "Kategori", enableSorting: true, cell: ({ row: { original: r } }) => <span className="block max-w-[180px] truncate">{r.categoryName ?? "—"}</span> },
    {
      id: "content", header: "İçerik", enableSorting: true,
      cell: ({ row: { original: r } }) => r.contents.length ? (
        <div className="flex flex-wrap gap-1">{r.contents.map((c) => <Badge key={c.kind + c.lang} variant="secondary" className="gap-1 text-[10px]">{c.kind === "page" ? "Site" : "YT"} {c.lang.toUpperCase()}{c.edited && <PenLine className="size-3" />}</Badge>)}</div>
      ) : <span className="text-muted-foreground">—</span>,
    },
    { id: "sites", header: "Sitelerde", enableSorting: true, cell: ({ row: { original: r } }) => r.sitesPublished ? <span className="tabular-nums">{r.sitesPublished}</span> : <span className="text-muted-foreground">—</span> },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [sel, pageRows, pageAll, selected, max]);

  const selectAll = async () => {
    setAllBusy(true);
    try {
      const ids = await fetchAffiliateProductIds(eff, search);
      onChange([...new Set([...selected, ...ids])].slice(0, max ?? Infinity));
    } finally { setAllBusy(false); }
  };

  return (
    <DataGrid<AffiliateProductGridRow>
      columns={columns}
      fetcher={async (q: DataGridQuery) => { setSearch(q.globalFilter); const r = await fetchAffiliateProductsPage(q, eff); setPageRows(r.rows); return r; }}
      getRowId={(r) => r.id}
      reloadKey={f.reloadKey}
      searchPlaceholder="Ürün adı, ASIN / ilan no, marka, kategori…"
      filtersSlot={<ProductFilterFields draft={f.draft} set={f.set} facets={facets} hide={hide} />}
      onApplyFilters={() => f.apply()}
      onClearFilters={f.clear}
      activeFilterCount={f.activeCount}
      defaultColumnVisibility={{}}
      toolbarExtra={() => (
        <>
          <Button size="sm" variant="outline" onClick={selectAll} disabled={allBusy}>
            {allBusy ? <Loader2 className="size-4 animate-spin" /> : <CheckCheck className="size-4" />} Eşleşen tümünü seç
          </Button>
          {selected.length > 0 && <Button size="sm" variant="ghost" onClick={() => onChange([])}>Seçimi temizle ({selected.length})</Button>}
          {toolbarExtra}
        </>
      )}
    />
  );
}
