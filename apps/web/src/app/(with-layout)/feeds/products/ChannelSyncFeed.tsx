"use client";
// Ürün Havuzu > "Güncelleme Sırası": kanallara (site/pazaryeri) yapılan gönderimlerin CANLI akışı.
// Kaynak: channel_sync_logs — feed senkronu her gerçek push'ta buraya yazar (publishCore).
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ChannelSyncFeedRow } from "@velocity/db";
import { Info, Radio, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { timeAgo } from "@/lib/feeds/format";
import { fetchChannelSyncFeed, fetchPendingSyncQueue, forceSyncAllPublished } from "./actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
        <strong>Güncelleme sırası boş.</strong> Verisi değişip henüz siteye gitmemiş ürün yok.
        <span className="mt-1 block text-emerald-700/80 dark:text-emerald-400/80">
          Not: buraya yalnız <strong>bir sitede yayında olan</strong> ürünler girer. Senkron popup&apos;ındaki
          &quot;X güncellendi&quot; sayısı <strong>havuza</strong> yazılan ürünü sayar; bunların yalnız yayınlanmış
          olanları siteye gönderilir. Ürünler yayında değilse (veya çok hızlı gönderildiyse) bu liste boş görünür.
        </span>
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

const ACTION_OPTS = [
  { value: "", label: "Tümü" },
  { value: "price-stock", label: "Fiyat/Stok" },
  { value: "publish", label: "Yayınlandı" },
  { value: "unpublish", label: "Yayından Kaldırıldı" },
  { value: "error", label: "Hata" },
];

export function ChannelSyncFeed({ feedId }: { feedId?: string } = {}) {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [live, setLive] = React.useState(true);
  // Gönderim Geçmişi filtreleri (uygulanan). draft = offcanvas'ta düzenlenen, henüz uygulanmamış.
  const [flt, setFlt] = React.useState<{ action: string; note: string; priceMin: string; priceMax: string }>({ action: "", note: "", priceMin: "", priceMax: "" });
  const [draft, setDraft] = React.useState(flt);
  const activeCount = [flt.action, flt.note, flt.priceMin, flt.priceMax].filter((v) => v !== "").length;
  const extra = { action: flt.action || undefined, note: flt.note || undefined, priceMin: flt.priceMin ? Number(flt.priceMin) : undefined, priceMax: flt.priceMax ? Number(flt.priceMax) : undefined };
  const applyFlt = () => { setFlt(draft); setReloadKey((k) => k + 1); };
  const clearFlt = () => { const e = { action: "", note: "", priceMin: "", priceMax: "" }; setDraft(e); setFlt(e); setReloadKey((k) => k + 1); };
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
    { accessorKey: "note", header: "Ne Gönderildi", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      if (r.note) return <span title={r.note} className="block max-w-[240px] truncate text-xs text-muted-foreground">{r.note}</span>;
      // Not boşsa gönderilen alanlardan türet (geriye dönük — eski kayıtlar için de çalışır).
      const parts: string[] = [];
      if (r.salePrice != null) parts.push("Fiyat");
      if (r.quantity != null) parts.push("Stok");
      return parts.length
        ? <span className="text-xs text-muted-foreground">{parts.join(" + ")} güncellendi</span>
        : <span className="text-muted-foreground">—</span>;
    } },
  ], []);

  const [syncingAll, setSyncingAll] = React.useState(false);
  const runSyncAll = async () => {
    if (!(await confirmDialog({
      title: "Tüm yayınları siteye yeniden gönder",
      text: "Yayındaki TÜM ürünlerin güncel fiyat/stoğu — DEĞİŞMESE bile — sitelere ZORLA yeniden gönderilecek (emin olmak / toplu düzeltme için). Arka planda çalışır; çok ürün varsa saatler sürebilir. NOT: WooCommerce'de Import WP gibi fiyat yazan başka bir eklenti açıksa gönderdiğimiz fiyatı yine ezebilir. Başlatılsın mı?",
      confirmText: "Evet, başlat",
    }))) return;
    setSyncingAll(true);
    try {
      const r = await forceSyncAllPublished();
      if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
      if (r.count === 0) toast.info("Yayında ürün yok.");
      else if (r.alreadyRunning) toast.info("Zaten çalışan bir toplu senkron var — o devam ediyor.");
      else toast.success(`${r.count} ürün arka planda yeniden gönderilmeye başlandı. Gönderimler aşağıdaki geçmişte görünecek.`);
    } catch { toast.error("Başlatılamadı — bağlantı hatası."); }
    finally { setSyncingAll(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
        <span className="text-xs text-muted-foreground"><strong className="text-foreground">Emin değil misin?</strong> Yayındaki tüm ürünlerin fiyat/stoğunu — değişmese bile — sitelere zorla yeniden gönder.</span>
        <Button size="sm" variant="outline" onClick={runSyncAll} disabled={syncingAll}>
          {syncingAll ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
          Tüm Yayınları Yeniden Gönder
        </Button>
      </div>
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
        fetcher={(q: DataGridQuery) => fetchChannelSyncFeed(q, feedId, extra)}
        getRowId={(r) => r.id}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün adı / SKU ara"
        activeFilterCount={activeCount}
        onApplyFilters={applyFlt}
        onClearFilters={clearFlt}
        filtersSlot={(
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>İşlem Tipi</Label>
              <select value={draft.action} onChange={(e) => setDraft((d) => ({ ...d, action: e.target.value }))}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
                {ACTION_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Notta Ara</Label>
              <Input value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} placeholder="ör. içerik, uygulamadı, name" />
            </div>
            <div className="space-y-1.5">
              <Label>Gönderilen Fiyat Aralığı (₺)</Label>
              <div className="flex items-center gap-2">
                <Input type="number" value={draft.priceMin} onChange={(e) => setDraft((d) => ({ ...d, priceMin: e.target.value }))} placeholder="min" />
                <span className="text-muted-foreground">—</span>
                <Input type="number" value={draft.priceMax} onChange={(e) => setDraft((d) => ({ ...d, priceMax: e.target.value }))} placeholder="max" />
              </div>
            </div>
          </div>
        )}
      />
    </div>
  );
}
