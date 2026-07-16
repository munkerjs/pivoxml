"use client";
// Ürün Havuzu > "Güncelleme Sırası": kanallara (site/pazaryeri) yapılan gönderimlerin CANLI akışı.
// Kaynak: channel_sync_logs — feed senkronu her gerçek push'ta buraya yazar (publishCore).
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ChannelSyncFeedRow } from "@velocity/db";
import { Info, Radio } from "lucide-react";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/feeds/format";
import { fetchChannelSyncFeed } from "./actions";

type Variant = "default" | "secondary" | "destructive" | "outline" | "success";
const ACTION: Record<string, { label: string; variant: Variant }> = {
  "price-stock": { label: "Fiyat/Stok", variant: "secondary" },
  publish: { label: "Yayınlandı", variant: "success" },
  unpublish: { label: "Yayından Kaldırıldı", variant: "outline" },
  "stock-zero": { label: "Stok Sıfırlandı", variant: "outline" },
  link: { label: "Bağlandı", variant: "outline" },
  error: { label: "Hata", variant: "destructive" },
};
const SOURCE: Record<string, string> = {
  "feed-sync": "Feed senkronu", manual: "Manuel", publish: "Yayınlama", adopt: "Devralma", reprice: "Repricing",
};
const PLATFORM: Record<string, string> = {
  woocommerce: "WooCommerce", smartstore: "SmartStore", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11",
};
const fmtTRY = (v: string | null) => (v == null ? "—" : `₺ ${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`);

export function ChannelSyncFeed() {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [live, setLive] = React.useState(true);
  React.useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setReloadKey((k) => k + 1), 3000);
    return () => clearInterval(t);
  }, [live]);

  const columns = React.useMemo<ColumnDef<ChannelSyncFeedRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Zaman", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{timeAgo(row.original.createdAt)}</span> },
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
      const img = row.original.mscImage;
      // eslint-disable-next-line @next/next/no-img-element
      return img ? <img src={img} alt="" className="size-8 rounded object-cover" /> : <div className="size-8 rounded bg-muted" />;
    } },
    { accessorKey: "mscName", header: "Ürün", enableSorting: false, cell: ({ row }) => (
      <div className="min-w-0">
        <div className="max-w-[240px] truncate font-medium">{row.original.mscName ?? "—"}</div>
        <div className="truncate font-mono text-[10px] text-muted-foreground">{row.original.sku || "—"}</div>
      </div>
    ) },
    { accessorKey: "channelName", header: "Kanal", enableSorting: false, cell: ({ row }) => (
      <div className="min-w-0">
        <div className="max-w-[160px] truncate">{row.original.channelName ?? "—"}</div>
        {row.original.channelType && <div className="text-[10px] text-muted-foreground">{PLATFORM[row.original.channelType] ?? row.original.channelType}</div>}
      </div>
    ) },
    { accessorKey: "action", header: "İşlem", enableSorting: false, cell: ({ row }) => {
      const a = ACTION[row.original.action] ?? { label: row.original.action, variant: "outline" as Variant };
      return <Badge variant={a.variant}>{a.label}</Badge>;
    } },
    { accessorKey: "salePrice", header: "Gönderilen Fiyat", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{fmtTRY(row.original.salePrice)}</span> },
    { accessorKey: "quantity", header: "Gönderilen Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.quantity ?? "—"}</span> },
    { accessorKey: "source", header: "Kaynak", enableSorting: false, cell: ({ row }) => <span className="text-xs text-muted-foreground">{SOURCE[row.original.source] ?? row.original.source}</span> },
    { accessorKey: "note", header: "Not", enableSorting: false, cell: ({ row }) => {
      const n = row.original.note;
      return n ? <span title={n} className="block max-w-[220px] truncate text-xs text-muted-foreground">{n}</span> : <span className="text-muted-foreground">—</span>;
    } },
  ], []);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-700 dark:text-sky-400">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Sitelere/pazaryerlerine yapılan <strong>gerçek gönderimler</strong> (en yeni üstte). Feed senkronu bittiğinde yayındaki ürünler sırayla gönderilir.
            {" "}<strong>Fiyat/stok değişmeyen ürün gönderilmez</strong> (site boşuna yorulmasın diye) — bu yüzden burada da görünmez.
          </span>
        </div>
        <Button variant={live ? "default" : "outline"} size="sm" onClick={() => setLive((v) => !v)}>
          <Radio className={`size-4 ${live ? "animate-pulse" : ""}`} /> {live ? "Canlı" : "Duraklatıldı"}
        </Button>
      </div>
      <DataGrid<ChannelSyncFeedRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchChannelSyncFeed(q)}
        getRowId={(r) => r.id}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün adı / SKU ara"
      />
    </div>
  );
}
