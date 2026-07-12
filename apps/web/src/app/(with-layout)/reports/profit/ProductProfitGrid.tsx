"use client";
// Ürün-kâr gridi: kanal filtresi + arama/sıralama/sayfalama + ciro/kâr/adet/sipariş progress bar'ları.
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, ImageOff } from "lucide-react";
import type { ProductProfitRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchProductProfitPage } from "./actions";

const SRC_LABEL: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const SOURCE_OPTS = ["woocommerce", "trendyol", "hepsiburada", "n11", "smartstore", "shop"];
const money = (v: number) => `₺${v.toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

/** Sayısal hücre: değer + oransal bar. tone renk sınıfını belirler. */
function Bar({ value, max, label, tone }: { value: number; max: number; label: string; tone: "revenue" | "profit" | "qty" | "orders" }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const neg = value < 0;
  const barColor = tone === "profit" ? (neg ? "bg-destructive" : "bg-emerald-500")
    : tone === "revenue" ? "bg-primary" : tone === "qty" ? "bg-sky-500" : "bg-amber-500";
  const textColor = tone === "profit" ? (neg ? "text-destructive" : "text-emerald-600") : "";
  return (
    <div className="min-w-[92px]">
      <div className={`text-right text-xs font-medium tabular-nums ${textColor}`}>{label}</div>
      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${neg ? 0 : pct}%` }} />
      </div>
    </div>
  );
}

export function ProductProfitGrid({ range }: { range: { from?: string; to?: string } }) {
  const [source, setSource] = React.useState<string>("");       // uygulanan kanal filtresi
  const [draftSource, setDraftSource] = React.useState<string>(""); // offcanvas taslağı
  const [reloadKey, setReloadKey] = React.useState(0);
  const maxRef = React.useRef({ revenue: 0, profit: 0, qty: 0, orders: 0 });
  const [, force] = React.useState(0);

  // range/source değişince yenile.
  React.useEffect(() => { setReloadKey((k) => k + 1); }, [range.from, range.to, source]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const page = await fetchProductProfitPage(q, range, source || undefined);
    maxRef.current = { revenue: page.maxRevenue, profit: page.maxProfit, qty: page.maxQty, orders: page.maxOrders };
    force((n) => n + 1);
    return { rows: page.rows, total: page.total };
  }, [range, source]);

  const columns = React.useMemo<ColumnDef<ProductProfitRow, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Ürün", enableSorting: true,
      cell: ({ row }) => {
        const p = row.original;
        return (
          <div className="flex items-center gap-2.5">
            {p.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image} alt="" className="size-9 shrink-0 rounded border object-cover" loading="lazy" />
            ) : (
              <div className="flex size-9 shrink-0 items-center justify-center rounded border bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="line-clamp-1 font-medium">{p.name}</span>
                {p.mscId && (
                  <a href={`/msc/${p.mscId}`} target="_blank" rel="noopener noreferrer" title="Ürünü yeni sekmede aç"
                     className="shrink-0 text-muted-foreground hover:text-primary"><ExternalLink className="size-3.5" /></a>
                )}
              </div>
              {p.sku && <div className="text-xs text-muted-foreground">SKU: {p.sku}</div>}
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "sources", header: "Kanal", enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.sources.map((s) => <Badge key={s} variant="outline" className="text-[10px]">{SRC_LABEL[s] ?? s}</Badge>)}
        </div>
      ),
    },
    { accessorKey: "qty", header: "Adet", enableSorting: true, cell: ({ row }) => <Bar value={row.original.qty} max={maxRef.current.qty} label={String(row.original.qty)} tone="qty" /> },
    { accessorKey: "orders", header: "Sipariş", enableSorting: true, cell: ({ row }) => <Bar value={row.original.orders} max={maxRef.current.orders} label={String(row.original.orders)} tone="orders" /> },
    { accessorKey: "revenue", header: "Ciro", enableSorting: true, cell: ({ row }) => <Bar value={row.original.revenue} max={maxRef.current.revenue} label={money(row.original.revenue)} tone="revenue" /> },
    { accessorKey: "profit", header: "Net Kâr", enableSorting: true, cell: ({ row }) => <Bar value={row.original.profit} max={maxRef.current.profit} label={money(row.original.profit)} tone="profit" /> },
  ], []);

  const filtersSlot = (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">Kanal</label>
      <select
        className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
        value={draftSource} onChange={(e) => setDraftSource(e.target.value)}
      >
        <option value="">Tümü</option>
        {SOURCE_OPTS.map((s) => <option key={s} value={s}>{SRC_LABEL[s]}</option>)}
      </select>
    </div>
  );

  return (
    <DataGrid<ProductProfitRow>
      columns={columns}
      fetcher={fetcher}
      getRowId={(p) => `${p.mscId ?? ""}|${p.sku ?? ""}|${p.name}`}
      enableColumnToggle
      enableSortMenu
      defaultSort={[{ id: "profit", desc: true }]}
      reloadKey={reloadKey}
      searchPlaceholder="Ürün adı / SKU ara…"
      filtersSlot={filtersSlot}
      activeFilterCount={source ? 1 : 0}
      onApplyFilters={() => setSource(draftSource)}
      onClearFilters={() => { setDraftSource(""); setSource(""); }}
    />
  );
}
