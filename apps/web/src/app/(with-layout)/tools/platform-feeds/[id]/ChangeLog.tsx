"use client";
// Platform feed değişiklik günlüğü: hangi ürün XML'de ne zaman eklendi / kaldırıldı / fiyatı-stoğu değişti.
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDown, ArrowRight, ArrowUp, ExternalLink } from "lucide-react";
import type { FeedChangeRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { FILTER_REASONS } from "@/lib/siteFeeds/platform";
import { listFeedChangesAction, summarizeFeedChangesAction } from "../actions";

const KINDS: { v: string; label: string }[] = [
  { v: "", label: "Tüm değişiklikler" }, { v: "added", label: "Eklenenler" }, { v: "removed", label: "Kaldırılanlar" },
  { v: "price", label: "Fiyatı değişenler" }, { v: "price_up", label: "Fiyatı artanlar" }, { v: "price_down", label: "Fiyatı düşenler" },
  { v: "stock", label: "Stoğu değişenler" }, { v: "stock_out", label: "Stoğu bitenler" }, { v: "availability", label: "Stok durumu değişenler" },
];
const RANGES = [{ v: "1h", label: "Son 1 saat" }, { v: "24h", label: "Son 24 saat" }, { v: "7d", label: "Son 7 gün" }, { v: "30d", label: "Son 30 gün" }, { v: "90d", label: "Son 90 gün" }];
const AVAIL: Record<string, string> = { in_stock: "Stokta", out_of_stock: "Stokta yok", backorder: "Ön sipariş", preorder: "Ön satış" };
const KIND_BADGE: Record<string, { label: string; cls: string }> = {
  added: { label: "Eklendi", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  removed: { label: "Kaldırıldı", cls: "border-destructive/40 bg-destructive/10 text-destructive" },
  price: { label: "Fiyat", cls: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  stock: { label: "Stok", cls: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-400" },
  availability: { label: "Durum", cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
};
const REASONS: Record<string, string> = { ...FILTER_REASONS, site_deleted: "Siteden silindi / yayından kalktı" };
const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dt = (s: string) => new Date(s).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const sel = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

function PriceCell({ r }: { r: FeedChangeRow }) {
  if (r.oldPrice == null && r.newPrice == null) return <span className="text-muted-foreground">—</span>;
  if (r.oldPrice == null) return <span className="tabular-nums">{tl(r.newPrice!)}</span>;
  if (r.newPrice == null) return <span className="tabular-nums text-muted-foreground line-through">{tl(r.oldPrice)}</span>;
  if (!r.kinds.includes("price")) return <span className="tabular-nums text-muted-foreground">{tl(r.newPrice)}</span>;
  const up = r.newPrice > r.oldPrice, pct = r.oldPrice ? ((r.newPrice - r.oldPrice) / r.oldPrice) * 100 : 0;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 tabular-nums">
      <span className="text-muted-foreground">{tl(r.oldPrice)}</span><ArrowRight className="size-3 text-muted-foreground" /><b>{tl(r.newPrice)}</b>
      <span className={`inline-flex items-center text-xs ${up ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}`}>{up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{Math.abs(pct).toFixed(1)}%</span>
    </span>
  );
}
function StockCell({ r }: { r: FeedChangeRow }) {
  const avail = r.kinds.includes("availability") ? <div className="text-xs text-muted-foreground">{AVAIL[r.oldAvail ?? ""] ?? r.oldAvail} → <b className="text-foreground">{AVAIL[r.newAvail ?? ""] ?? r.newAvail}</b></div> : null;
  if (r.oldQty == null && r.newQty == null) return <span className="text-muted-foreground">—</span>;
  if (r.oldQty == null || r.newQty == null) return <><span className="tabular-nums">{r.newQty ?? r.oldQty}</span>{avail}</>;
  if (!r.kinds.includes("stock")) return <><span className="tabular-nums text-muted-foreground">{r.newQty}</span>{avail}</>;
  return <><span className="inline-flex items-center gap-1 tabular-nums"><span className="text-muted-foreground">{r.oldQty}</span><ArrowRight className="size-3 text-muted-foreground" /><b className={r.newQty === 0 ? "text-destructive" : ""}>{r.newQty}</b></span>{avail}</>;
}

export function ChangeLog({ feedId }: { feedId: string }) {
  const [kind, setKind] = React.useState("");
  const [range, setRange] = React.useState("24h");
  const [reload, setReload] = React.useState(0);
  const [sum, setSum] = React.useState<Awaited<ReturnType<typeof summarizeFeedChangesAction>> | null>(null);
  const filterRef = React.useRef({ kind, range });
  filterRef.current = { kind, range };
  React.useEffect(() => { summarizeFeedChangesAction(feedId, range).then(setSum).catch(() => setSum(null)); }, [feedId, range, reload]);
  const fetcher = React.useCallback((q: DataGridQuery) => listFeedChangesAction(feedId, q, filterRef.current), [feedId]);

  const columns = React.useMemo<ColumnDef<FeedChangeRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Zaman", enableSorting: true, cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums">{dt(row.original.createdAt)}</span> },
    { accessorKey: "itemId", header: "SKU / ID", enableSorting: true, cell: ({ row }) => <span className="font-mono text-xs">{row.original.itemId}</span> },
    { accessorKey: "title", header: "Ürün", enableSorting: true, cell: ({ row }) => {
      const r = row.original;
      // Kartı olan ürün → ürün detayı; yoksa sitedeki ürün sayfası (yeni sekmede).
      const href = r.mscId ? `/msc/${r.mscId}?from=sold` : r.siteUrl;
      return href
        ? <a href={href} target="_blank" rel="noopener noreferrer" title={r.mscId ? "Ürün detayını yeni sekmede aç" : "Sitedeki ürün sayfasını aç (pivoxml'de kartı yok)"}
            className="line-clamp-2 max-w-md text-[var(--link)] hover:underline">{r.title}{!r.mscId && <ExternalLink className="ml-1 inline size-3 align-baseline" />}</a>
        : <span className="line-clamp-2 max-w-md" title={r.title}>{r.title}</span>;
    } },
    { id: "kinds", header: "Değişiklik", enableSorting: false, cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">{row.original.kinds.map((k) => <span key={k} className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${KIND_BADGE[k]?.cls ?? ""}`}>{KIND_BADGE[k]?.label ?? k}</span>)}</div>
    ) },
    { id: "price", header: "Fiyat (₺)", enableSorting: true, cell: ({ row }) => <PriceCell r={row.original} /> },
    { id: "qty", header: "Stok", enableSorting: true, cell: ({ row }) => <StockCell r={row.original} /> },
    { accessorKey: "reason", header: "Neden", enableSorting: false, cell: ({ row }) => row.original.reason ? <span className="text-xs text-muted-foreground">{REASONS[row.original.reason] ?? row.original.reason}</span> : null },
  ], []);

  const chip = (k: string, label: string, n: number | undefined) => (
    <button type="button" onClick={() => { setKind(kind === k ? "" : k); setReload((x) => x + 1); }}
      className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${kind === k ? "border-primary bg-primary/10" : "hover:bg-muted"}`}>
      {label}: <b className="tabular-nums">{(n ?? 0).toLocaleString("tr-TR")}</b>
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {chip("added", "Eklenen", sum?.added)}{chip("removed", "Kaldırılan", sum?.removed)}
        {chip("price_up", "Fiyatı artan", sum?.price_up)}{chip("price_down", "Fiyatı düşen", sum?.price_down)}
        {chip("stock", "Stoğu değişen", sum?.stock)}{chip("stock_out", "Stoğu biten", sum?.stock_out)}
        <span className="ml-auto text-xs text-muted-foreground">{sum?.last ? `${sum.runs} güncelleme · son: ${dt(sum.last)}` : "Bu aralıkta değişiklik yok"}</span>
      </div>
      <DataGrid<FeedChangeRow>
        columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reload} searchPlaceholder="SKU, ürün adı veya Woo ID ara…"
        defaultSort={[{ id: "createdAt", desc: true }]}
        toolbarExtra={({ resetPage }) => (
          <>
            <select className={sel} value={kind} onChange={(e) => { setKind(e.target.value); resetPage(); setReload((x) => x + 1); }}>{KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}</select>
            <select className={sel} value={range} onChange={(e) => { setRange(e.target.value); resetPage(); setReload((x) => x + 1); }}>{RANGES.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}</select>
          </>
        )}
      />
      <p className="text-[11px] text-muted-foreground">Feed her yeniden üretildiğinde bir önceki çıktıyla karşılaştırılır; yalnız değişen ürünler kaydedilir (90 gün saklanır). Fiyat KDV dahil satış fiyatıdır (indirimdeyse indirimli). Günlük, bu özellik açıldıktan sonraki ikinci üretimden itibaren dolar.</p>
    </div>
  );
}
