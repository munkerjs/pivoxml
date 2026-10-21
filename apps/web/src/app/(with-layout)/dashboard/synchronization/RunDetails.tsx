"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { MonitorRun, MonitorRunDetails, MonitorRunItem } from "@/lib/syncMonitor/state";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fetchMonitorRunDetails } from "./actions";

function date(at: number | null | undefined) {
  return at == null ? "—" : new Date(at).toLocaleString("tr-TR");
}

/** İş başına bağlanır; kapanınca veya site değişince bekleyen yanıtlar geçersizleşir. */
export default function RunDetails({ channelId, run: initialRun, onClose }: {
  channelId: string; run: MonitorRun; onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [filter, setFilter] = useState({ search: "", state: "" });
  const [details, setDetails] = useState<MonitorRunDetails | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(Date.now());
  const mounted = useRef(true);
  const sequence = useRef(0);
  const pending = useRef(0);
  const run = details?.run ?? initialRun;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; sequence.current++; };
  }, []);

  const fetcher = useCallback(async (query: DataGridQuery) => {
    const request = ++sequence.current;
    pending.current++;
    setLoading(true);
    try {
      const result = await fetchMonitorRunDetails(channelId, initialRun.id, query.pageIndex, query.pageSize, filter);
      if (mounted.current && request === sequence.current) {
        setDetails(result);
        setMissing(result === null);
        setError("");
        setNow(Date.now());
      }
      return { rows: result?.rows ?? [], total: result?.total ?? 0 };
    } catch (cause) {
      if (mounted.current && request === sequence.current) setError("İşlem ayrıntıları alınamadı. Görünen kayıtlar güncel olmayabilir; yeniden deneyin.");
      throw cause;
    } finally {
      pending.current--;
      if (mounted.current && request === sequence.current) setLoading(false);
    }
  }, [channelId, initialRun.id, filter]);

  useEffect(() => {
    if (run.state !== "running" || missing || details?.available === false) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setNow(Date.now());
      if (!pending.current) setReloadKey((key) => key + 1);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [run.state, missing, details?.available]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onClose]);

  const fresh = run.state === "running" && now - run.updatedAt <= 90_000;
  const columns = useMemo<ColumnDef<MonitorRunItem, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün", enableSorting: false, cell: ({ row }) => <a href={`/msc/${encodeURIComponent(row.original.id)}`} target="_blank" rel="noopener noreferrer" title={row.original.name} className="block w-44 max-w-44 truncate font-medium text-primary hover:underline">{row.original.name || "Ürün detayı"}</a> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="block w-28 truncate text-xs" title={row.original.sku ?? undefined}>{row.original.sku ?? "—"}</span> },
    { accessorKey: "state", header: "İşlem sonucu", enableSorting: false, cell: ({ row }) => {
      const item = row.original;
      const labels: Record<MonitorRunItem["state"], string> = {
        sending: fresh && now - item.at <= 90_000 ? "Gönderiliyor" : "Sonuç kaydı yok",
        sent: "Gönderildi", skipped: "Gönderim yapılmadı", error: "Hata / yeniden denenecek",
        removed: "Hedefte ürün bulunamadı", unknown: "Sonuç kaydı yok",
      };
      return <Badge variant={item.state === "error" ? "destructive" : item.state === "sent" ? "secondary" : "outline"}>{labels[item.state]}</Badge>;
    } },
    { accessorKey: "at", header: "Son hareket", enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-xs">{date(row.original.at)}</span> },
    { id: "priceChange", header: "Eski fiyat → Yeni fiyat", enableSorting: false, cell: ({ row }) => <ValueChange previous={row.original.previousPrice} next={row.original.price} /> },
    { id: "stockChange", header: "Eski stok → Yeni stok", enableSorting: false, cell: ({ row }) => <ValueChange previous={row.original.previousStock} next={row.original.stock} /> },
    { id: "sentFields", header: "Gönderilen alanlar", enableSorting: false, cell: ({ row }) => <span className="block w-36 whitespace-normal break-words text-xs">{row.original.sentFields?.map(field => fieldLabels[field] ?? field).join(", ") || "Alan kaydı yok"}</span> },
    { accessorKey: "note", header: "Açıklama", enableSorting: false, cell: ({ row }) => <span className="block w-44 whitespace-normal break-words text-xs text-muted-foreground">{row.original.note || (row.original.state === "skipped" ? "Bu ürüne gönderim yapılmadı." : "—")}</span> },
  ], [fresh, now]);

  return <Modal open onClose={onClose} title="Senkronizasyon işlem ayrıntıları" className="w-[96vw] max-w-[1800px] min-w-0 overflow-hidden">
    <div className="min-w-0 space-y-4" role="dialog" aria-label="Senkronizasyon işlem ayrıntıları" aria-modal="true">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-semibold">{run.processed.toLocaleString("tr-TR")} / {run.total.toLocaleString("tr-TR")} işlendi · {run.sent.toLocaleString("tr-TR")} gönderildi · {run.failed.toLocaleString("tr-TR")} hata</p>
          <p className="text-xs text-muted-foreground">İşlenen sayısına değişiklik gerekmeyen ve gönderim yapılmadan atlanan ürünler de dahildir.</p>
          <p className="text-xs text-muted-foreground">Başlangıç: {date(run.startedAt)} · Son sinyal: {date(run.updatedAt)}{run.finishedAt != null && <> · Bitiş: {date(run.finishedAt)}</>}</p>
        </div>
        <Button size="sm" variant="outline" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Yenile</Button>
      </div>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {missing && <p className="text-sm text-muted-foreground">İşlem kaydı bulunamadı veya 24 saatlik saklama süresi doldu.</p>}
      {details?.available === false && <p className="text-sm text-muted-foreground">Bu işlemde ürün bazlı ayrıntı kaydedilmemiş. Ayrıntılı takip yeni işlemlerde oluşur.</p>}
      {details?.available && <p className="text-xs text-muted-foreground">{(details.recordedTotal ?? details.total).toLocaleString("tr-TR")} ürünün ayrıntısı kaydedildi · İşlem kapsamı: {run.total.toLocaleString("tr-TR")} ürün. {(details.recordedTotal ?? details.total) < run.total && "Henüz hareket kaydı oluşmayan ürünler bu listede görünmez."} En son hareketler önce gösterilir.</p>}
      <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); setFilter({ search: search.trim(), state: stateFilter }); }}>
        <Input aria-label="Ürün adı, SKU veya açıklama ara" placeholder="Ürün adı, SKU veya açıklama ara…" className="w-full sm:max-w-sm" value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="İşlem sonucu filtresi" className="h-9 rounded-md border bg-background px-2 text-sm" value={stateFilter} onChange={e => setStateFilter(e.target.value)}>
          <option value="">Tüm sonuçlar</option><option value="sent">Gönderildi</option><option value="error">Hata</option><option value="skipped">Gönderim yapılmadı</option><option value="sending">Gönderiliyor</option><option value="removed">Hedefte bulunamadı</option><option value="unknown">Sonuç kaydı yok</option>
        </select>
        <Button size="sm" type="submit">Filtrele</Button>
        <Button size="sm" type="button" variant="outline" onClick={() => { setSearch(""); setStateFilter(""); setFilter({ search: "", state: "" }); }}>Temizle</Button>
      </form>
      <div className={missing || details?.available === false ? "hidden" : "min-w-0 overflow-x-auto"}>
        <DataGrid<MonitorRunItem> key={JSON.stringify(filter)} columns={columns} fetcher={fetcher} getRowId={(row) => row.id} reloadKey={reloadKey} hideSearch enableSelection={false} enableSortMenu={false} />
      </div>
      <p className="text-xs text-muted-foreground">İşlem ayrıntıları 24 saat saklanır. Gönderim değerleri siteye iletilmek istenen değerlerdir; sonucu durum sütunundan kontrol edin. Eski değer son başarılı gönderim kaydıdır; siteden canlı okunmaz. Yeni değer gönderilmek istenen değerdir, uygulanma sonucunu durum sütunundan kontrol edin. Eski işlemlerde önceki değer ve alan ayrıntısı bulunmayabilir. “—” gönderim değeri kaydedilmediğini belirtir. Gönderilen alanlar aynı değerle yeniden gönderilen alanları da içerir.{run.state === "running" && " Pencere açıkken 10 saniyede bir yenilenir."}</p>
    </div>
  </Modal>;
}

const fieldLabels: Record<string, string> = { price: "Fiyat", stock: "Stok", salePrice: "İndirimli fiyat", name: "Ürün adı", shortDescription: "Kısa açıklama", longDescription: "Açıklama", weight: "Ağırlık", images: "Görseller", additionalShipping: "Ek kargo ücreti", askPriceWhenOutOfStock: "Fiyat sorunuz ayarı", freeShipping: "Ücretsiz kargo", orderIncrement: "Adet artışı", seoMeta: "SEO meta" };
function ValueChange({ previous, next }: { previous?: number | null; next?: number | null }) {
  if (next == null) return <span className="text-muted-foreground">—</span>;
  const format = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return <div className="min-w-28 whitespace-nowrap text-xs"><span className="text-muted-foreground">{previous == null ? "Kayıt yok" : format(previous)}</span><span className="mx-2">→</span><span className="font-medium">{format(next)}</span>{previous != null && <p className="mt-1 text-muted-foreground">{previous === next ? "Aynı değer" : "Değişiklik gönderimi"}</p>}</div>;
}
