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
import { fetchChannelSyncFeed, fetchPendingSyncQueue } from "./actions";
import type { PendingSyncQueueRow } from "@velocity/db";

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

const FIELD_TR: Record<string, string> = {
  name: "Ad", shortDescription: "Kısa Açıklama", longDescription: "Uzun Açıklama",
  metaTitle: "Meta Title", metaDescription: "Meta Description", weight: "Ağırlık", images: "Görseller",
};

/** Bekleyen yayının tahmini durumu. Backoff: sonraki deneme = son deneme + 5dk×2^min(deneme,6);
 *  hiç denenmemişse sıradaki tur (feed kuyruğu ya da 5 dk'lık drain) alır. */
function pendingEta(r: PendingSyncQueueRow): { label: string; variant: "secondary" | "outline" | "destructive" } {
  if (!r.lastSyncAttemptAt) return { label: "Sırada — birkaç dk içinde", variant: "secondary" };
  const nextMs = new Date(r.lastSyncAttemptAt).getTime() + 5 * 60_000 * Math.pow(2, Math.min(r.syncAttempts, 6));
  const mins = Math.ceil((nextMs - Date.now()) / 60_000);
  if (mins <= 0) return { label: `Sırada (${r.syncAttempts}. deneme sonrası)`, variant: "secondary" };
  return { label: `Yeniden deneme ~${mins} dk sonra (${r.syncAttempts} başarısız)`, variant: "destructive" };
}

/** Sırada bekleyenler: verisi değişmiş, siteye yazılması KESİNLEŞMİŞ ama henüz gönderilmemiş yayınlar. */
function PendingQueue({ live, feedId }: { live: boolean; feedId?: string }) {
  const [rows, setRows] = React.useState<PendingSyncQueueRow[] | null>(null);
  React.useEffect(() => {
    let stop = false;
    const load = () => fetchPendingSyncQueue(feedId).then((r) => { if (!stop) setRows(r); }).catch(() => {});
    load();
    if (!live) return () => { stop = true; };
    const t = setInterval(load, 5000);
    return () => { stop = true; clearInterval(t); };
  }, [live, feedId]);

  if (rows == null) return null;
  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-400">
        <strong>Güncelleme sırası boş</strong> — verisi değişen tüm ürünler sitelere yazıldı. Yeni bir senkron değişiklik bulursa burada belirir.
      </div>
    );
  }
  return (
    <div className="rounded-md border">
      <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2">
        <span className="text-sm font-medium">Sırada Bekleyenler <Badge variant="secondary" className="ml-1">{rows.length}{rows.length >= 200 ? "+" : ""}</Badge></span>
        <span className="text-[11px] text-muted-foreground">Değişen veri siteye yazılana dek burada bekler; başarısız olan aralıklı yeniden denenir.</span>
      </div>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r) => {
              const eta = pendingEta(r);
              const fields = (r.pendingFields ?? []).map((f) => FIELD_TR[f] ?? f);
              return (
                <tr key={r.pubId} className="border-b last:border-0">
                  <td className="px-3 py-1.5">
                    <span className="font-medium">{r.name}</span>
                    {r.sku && <span className="ml-1.5 text-xs text-muted-foreground">{r.sku}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-xs text-muted-foreground">{PLATFORM[r.channelType] ?? r.channelType} · {r.channelName}</td>
                  <td className="px-3 py-1.5">
                    <span className="flex flex-wrap gap-1">
                      <Badge variant="outline">Fiyat/Stok</Badge>
                      {fields.map((f) => <Badge key={f} variant="outline">{f}</Badge>)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5"><Badge variant={eta.variant}>{eta.label}</Badge></td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-xs text-muted-foreground">{r.pendingAt ? timeAgo(r.pendingAt) : "ilk yayın bekliyor"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ChannelSyncFeed({ feedId }: { feedId?: string } = {}) {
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
      {/* GELECEK: henüz siteye gitmemiş, sıra bekleyen ürünler */}
      <PendingQueue live={live} feedId={feedId} />

      {/* GEÇMİŞ: siteye YAPILMIŞ gönderimler (channel_sync_logs). Her satır bir gönderim — aynı
          ürün fiyat/stok her değiştiğinde tekrar görünür; bu yüzden toplam satır ürün sayısından
          KAT KAT fazladır. 14 günden eski kayıtlar otomatik silinir. */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-700 dark:text-sky-400">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Gönderim Geçmişi</strong> — siteye/pazaryerine YAPILMIŞ gönderimlerin kaydı (en yeni üstte).
            Her satır tek bir gönderimdir; aynı ürün her fiyat/stok değişiminde yeniden görünür, bu yüzden
            toplam satır sayısı üründen çok fazladır. Son 14 gün tutulur. Bekleyenler yukarıda; buraya
            gönderildikçe düşer.
          </span>
        </div>
        <Button variant={live ? "default" : "outline"} size="sm" onClick={() => setLive((v) => !v)}>
          <Radio className={`size-4 ${live ? "animate-pulse" : ""}`} /> {live ? "Canlı" : "Duraklatıldı"}
        </Button>
      </div>
      <DataGrid<ChannelSyncFeedRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchChannelSyncFeed(q, feedId)}
        getRowId={(r) => r.id}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün adı / SKU ara"
      />
    </div>
  );
}
