"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { SyncMonitorRow } from "@velocity/db";
import type { MonitorLive } from "@/lib/syncMonitor/telemetry";
import type { MonitorRun } from "@/lib/syncMonitor/state";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pause, Play, RefreshCw, Timer } from "lucide-react";
import { fetchMonitorHistory, fetchMonitorProducts, getMonitorOverview } from "./actions";
import RunDetails from "./RunDetails";

type Site = { id: string; name: string; active: boolean; pending: number; retrying: number; total: number };
type Overview = Awaited<ReturnType<typeof getMonitorOverview>>;
type History = Awaited<ReturnType<typeof fetchMonitorHistory>>;
type Filters = { feedId?: string; state?: string; from?: string; to?: string };
const selectClass = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm";
const states: Record<string, string> = { unlinked: "Site bağlantısı yok", pending: "Gönderim bekliyor", retry: "Yeniden denenecek", accepted: "Kanal onayı bekleniyor", idle: "Bekleyen değişiklik yok", removal_pending: "Stok sıfırlama bekliyor", removed: "Yayından kaldırıldı", disabled: "Senkronizasyon kapalı" };
const sourceLabels: Record<string, string> = { "stock-zero": "Stok sıfırlama", "feed-sync": "Feed sonrası senkronizasyon", "manual-sync": "Manuel senkronizasyon", "cron-sync": "Otomatik senkronizasyon", manual: "Manuel senkronizasyon", "site-drain": "Otomatik senkronizasyon", feed: "Feed sonrası senkronizasyon", automatic: "Otomatik senkronizasyon", cron: "Otomatik senkronizasyon" };
const fieldLabels: Record<string, string> = { price: "Fiyat", stock: "Stok", title: "Başlık", name: "Ürün adı", description: "Açıklama", images: "Görseller", categories: "Kategoriler" };
function date(value: Date | string | number | null | undefined) {
  if (value == null) return "Kayıt yok";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Kayıt yok" : d.toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
function StateBadge({ state }: { state: string }) {
  return <Badge variant={state === "retry" ? "destructive" : state === "pending" ? "secondary" : "outline"}>{states[state] ?? state}</Badge>;
}

export default function Monitor({ sites }: { sites: Site[] }) {
  const [channelId, setChannelId] = useState(sites[0]?.id ?? "");
  if (!sites.length) return <Card><CardContent className="py-8 text-sm text-muted-foreground">Takip edilecek site bulunamadı. Siteler bölümünden bir WooCommerce sitesi ekleyebilirsiniz.</CardContent></Card>;
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="w-full sm:max-w-md"><Label htmlFor="monitor-site">Site</Label>
        <select id="monitor-site" className={`${selectClass} mt-1.5`} value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {sites.map((site) => <option key={site.id} value={site.id}>{site.name}{site.active ? "" : " (pasif)"}</option>)}
        </select>
      </div>
      <p className="max-w-xl text-xs text-muted-foreground">XML okumalarını, bekleyen ürünleri ve siteye gönderimleri tek yerden izleyin.</p>
    </div>
    <SiteMonitor key={channelId} channelId={channelId} />
  </div>;
}

function SiteMonitor({ channelId }: { channelId: string }) {
  const [snapshot, setSnapshot] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showAllRuns, setShowAllRuns] = useState(false);
  const [selectedRun, setSelectedRun] = useState<MonitorRun | null>(null);
  const [now, setNow] = useState(Date.now());
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState<Filters>({});
  const applied = useRef<Filters>({});
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const gridPending = useRef(0);
  const [gridError, setGridError] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [history, setHistory] = useState<History>(null);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const historySeq = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; historySeq.current++; }; }, []);

  const refresh = useCallback(async () => {
    if (inFlight.current || document.hidden) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await getMonitorOverview(channelId);
      if (!mounted.current) return;
      setSnapshot(result); setError(""); setNow(Date.now());
      if (!gridPending.current) setReloadKey((key) => key + 1);
    } catch { if (mounted.current) setError("Canlı bilgiler yenilenemedi. Son alınan kayıtlar gösteriliyor."); }
    finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  }, [channelId]);
  useEffect(() => {
    if (paused) return;
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 10_000);
    const visible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [paused, refresh]);
  useEffect(() => { const timer = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1_000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    const seq = ++historySeq.current;
    setHistory(null); setHistoryError("");
    if (!productId) { setHistoryLoading(false); return; }
    setHistoryLoading(true);
    void fetchMonitorHistory(channelId, productId).then((result) => {
      if (mounted.current && seq === historySeq.current) setHistory(result);
    }).catch(() => { if (mounted.current && seq === historySeq.current) setHistoryError("Ürün geçmişi alınamadı."); })
      .finally(() => { if (mounted.current && seq === historySeq.current) setHistoryLoading(false); });
    return () => { historySeq.current++; };
  }, [channelId, productId]);
  const fetcher = useCallback(async (q: DataGridQuery) => {
    gridPending.current++;
    try {
      const result = await fetchMonitorProducts(channelId, q, applied.current);
      if (mounted.current) setGridError("");
      return result;
    } catch (err) { if (mounted.current) setGridError("Ürün listesi yenilenemedi. Görünen satırlar eski olabilir."); throw err; }
    finally { gridPending.current--; }
  }, [channelId]);
  const sendingIds = useMemo(() => new Set(
    snapshot?.live?.runs.filter((run) => run.state === "running" && run.phase === "sending" && now - run.updatedAt < 90_000 && now - snapshot.observedAt < 30_000)
      .flatMap((run) => run.current.map((item) => item.id)) ?? [],
  ), [snapshot, now]);
  const columns = useMemo<ColumnDef<SyncMonitorRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => <button type="button" className="max-w-72 truncate text-left font-medium text-primary hover:underline" onClick={() => setProductId(row.original.id)} title={row.original.name}>{row.original.name}</button> },
    { accessorKey: "sku", header: "SKU", cell: ({ row }) => <span className="text-xs">{row.original.sku ?? "—"}</span> },
    { accessorKey: "state", header: "Durum", cell: ({ row }) => sendingIds.has(row.original.mscId) ? <Badge variant="secondary">Gönderiliyor</Badge> : <StateBadge state={row.original.state} /> },
    { accessorKey: "feedName", header: "Kaynak feed", cell: ({ row }) => row.original.feedName ?? "Manuel / kaynak yok" },
    { accessorKey: "poolUpdatedAt", header: "Havuz kaydı güncellendi", cell: ({ row }) => <span className="whitespace-nowrap text-xs">{date(row.original.poolUpdatedAt)}</span> },
    { accessorKey: "pendingAt", header: "Kuyruğa alınma", cell: ({ row }) => <span className="whitespace-nowrap text-xs">{date(row.original.pendingAt)}</span> },
    { accessorKey: "lastSentAt", header: "Son başarılı gönderim", cell: ({ row }) => <span className="whitespace-nowrap text-xs">{date(row.original.lastSentAt)}</span> },
    { accessorKey: "attempts", header: "Başarısız deneme", cell: ({ row }) => row.original.attempts },
    { accessorKey: "nextRetryAt", enableSorting: false, header: "Tekrar denemeye uygun", cell: ({ row }) => <span className="whitespace-nowrap text-xs">{date(row.original.nextRetryAt)}</span> },
    { accessorKey: "lastPrice", header: "Son gönderilen fiyat", cell: ({ row }) => row.original.lastPrice ?? "Kayıt yok" },
    { accessorKey: "lastStock", header: "Son gönderilen stok", cell: ({ row }) => row.original.lastStock ?? "Kayıt yok" },
  ], [sendingIds]);
  const live: MonitorLive | null = snapshot?.live ?? null;
  const stale = !!snapshot && now - snapshot.observedAt > 30_000;
  const schedulerFresh = live?.schedulerFresh && !stale && now - live.observedAt < 30_000;
  const currentCount = sendingIds.size;
  const nextSeconds = schedulerFresh && live?.nextCheckAt ? Math.max(0, Math.ceil((live.nextCheckAt - now) / 1000)) : null;
  const overview = snapshot?.overview;
  const sortedRuns = [...(live?.runs ?? [])].sort((a, b) => Number(b.state === "running") - Number(a.state === "running") || b.startedAt - a.startedAt);
  const displayedRuns = showAllRuns ? sortedRuns : sortedRuns.slice(0, 3);
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-xs text-muted-foreground" role="status">{paused ? "Canlı yenileme duraklatıldı" : "10 saniyede bir yenilenir"} · Son gözlem: {date(snapshot?.observedAt)}</div>
      <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setPaused((value) => !value)}>{paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}{paused ? "Devam et" : "Duraklat"}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void refresh()}><RefreshCw className={`size-3.5 ${busy ? "animate-spin" : ""}`} />Yenile</Button></div>
    </div>
    {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {stale && <p className="text-xs text-amber-600">Görünen bilgiler güncel olmayabilir; son gözlem zamanını kontrol edin.</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[{ label: "İzlenen yayın", value: overview?.total }, { label: "Gönderim bekleyen", value: overview?.pending }, { label: "Şu an işlenen", value: live && !stale ? currentCount : undefined }, { label: "Yeniden denenecek", value: overview?.retrying }].map((metric) => <Card key={metric.label} className="py-0"><CardContent className="p-4"><p className="text-xs text-muted-foreground">{metric.label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{metric.value == null ? "—" : metric.value.toLocaleString("tr-TR")}</p></CardContent></Card>)}
    </div>
    <Card className="py-0"><CardContent className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Gönderim hareketleri</h3><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Timer className="size-3.5" />{nextSeconds == null ? "Otomatik kontrol zamanı bekleniyor" : nextSeconds === 0 ? "Otomatik kontrol bekleniyor" : `Sonraki otomatik kontrol: ${Math.floor(nextSeconds / 60)} dk ${nextSeconds % 60} sn`}</span></div>
      <p className="text-xs text-muted-foreground">Gönderim zamanı kuyruk yoğunluğuna ve yeniden deneme koşullarına bağlıdır. Son başarılı gönderim: {date(overview?.lastSentAt)}.</p>
      {!live ? <p className="text-sm text-muted-foreground">Canlı iş kaydı alınamadı.</p> : !live.runs.length ? <p className="text-sm text-muted-foreground">Bu site için yakın tarihli iş kaydı yok.</p> : <div className="max-h-[480px] space-y-3 overflow-y-auto">{displayedRuns.map((run) => <div key={run.id} className="min-w-0 rounded-md border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium">{sourceLabels[run.source] ?? "Senkronizasyon"}</span><Badge variant="outline">{run.state === "interrupted" ? "Kesildi / güncel sinyal yok" : run.state === "done" ? (run.failed > 0 ? "Hatalarla tamamlandı" : "Tamamlandı") : stale ? "Son gözlemde çalışıyordu" : run.phase === "preparing" ? "Hazırlanıyor" : run.phase === "waiting" ? "Bekliyor" : "Gönderiliyor"}</Badge></div>
        <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground"><span>{run.processed.toLocaleString("tr-TR")} / {run.total.toLocaleString("tr-TR")} işlendi</span><span>%{run.total ? Math.round(run.processed / run.total * 100) : 0} · {run.sent} gönderildi · {run.failed} hata</span></div>
        <progress aria-label="İş ilerlemesi" className="mt-2 h-1.5 w-full accent-primary" max={Math.max(1, run.total)} value={Math.min(run.processed, Math.max(1, run.total))} />
        <p className="mt-1 text-xs text-muted-foreground">Başlangıç: {date(run.startedAt)} · Son sinyal: {date(run.updatedAt)}{run.finishedAt && <> · Bitiş: {date(run.finishedAt)}</>}</p>
        <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setSelectedRun(run)}>Detaylar</Button>
        {!!run.current.length && <details className="mt-2 text-xs"><summary className="cursor-pointer text-primary">İşlenen ürünler ({run.current.length})</summary><ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">{run.current.slice(0, 20).map((item) => <li key={item.id} className="truncate" title={item.name}>{item.name} <span className="text-muted-foreground">{item.sku ?? ""}</span></li>)}</ul>{run.current.length > 20 && <p className="text-muted-foreground">İlk 20 ürün gösteriliyor.</p>}</details>}
      </div>)}</div>}
      {!!live && live.runs.length > 3 && <Button variant="ghost" size="sm" onClick={() => setShowAllRuns((value) => !value)}>{showAllRuns ? "Daha az göster" : `Tüm iş kayıtları (${live.runs.length})`}</Button>}
      {snapshot?.manual && !live?.runs.some((run) => run.source === "manual") && <div className="rounded-md border p-3 text-xs"><p className="font-medium">Manuel gönderim kaydı · {snapshot.manual.state === "queued" ? "Kuyrukta" : snapshot.manual.state === "done" ? "Tamamlandı" : snapshot.manual.state === "error" ? "Hata" : "Son kayıtta çalışıyor"}</p><p className="mt-1 text-muted-foreground">{snapshot.manual.processed} / {snapshot.manual.total} işlendi · {snapshot.manual.sent} gönderildi · {snapshot.manual.failed} hata · Başlangıç: {date(snapshot.manual.startedAt)}</p>{snapshot.manual.current && <p className="mt-1 truncate">{snapshot.manual.current}</p>}</div>}
    </CardContent></Card>
    <Card className="py-0"><CardContent className="p-4"><details><summary className="cursor-pointer text-sm font-semibold">Kaynak feedler ({overview?.feeds.length ?? 0})</summary><p className="my-2 text-xs text-muted-foreground">Son okuma sonuçlarıdır; ürünün hangi alanının değiştiğini tek başına göstermez.</p><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b text-muted-foreground"><th className="p-2">Feed</th><th className="p-2">Durum</th><th className="p-2">Son okuma</th><th className="p-2">Bitiş</th><th className="p-2">Güncellenen</th></tr></thead><tbody>{overview?.feeds.map((feed) => <tr key={feed.id} className="border-b last:border-0"><td className="p-2">{feed.name}</td><td className="p-2">{({ running: "Okunuyor", success: "Tamamlandı", completed: "Tamamlandı", done: "Tamamlandı", failed: "Hata", error: "Hata", queued: "Kuyrukta", pending: "Bekliyor" } as Record<string, string>)[feed.status ?? ""] ?? (feed.status ?? "Kayıt yok")}</td><td className="whitespace-nowrap p-2">{date(feed.lastRunAt)}</td><td className="whitespace-nowrap p-2">{date(feed.finishedAt)}</td><td className="p-2">{feed.updatedCount}</td></tr>)}</tbody></table>{!overview?.feeds.length && <p className="py-3 text-muted-foreground">Kaynak feed kaydı yok.</p>}</div></details></CardContent></Card>
    <Card className="min-w-0 py-0"><CardContent className="min-w-0 p-4">
      <h3 className="mb-1 text-sm font-semibold">Ürün bazında takip</h3><p className="mb-3 text-xs text-muted-foreground">Ürün adına tıklayarak gönderim geçmişini ve hata nedenlerini inceleyin.</p>
      {gridError && <p role="alert" className="mb-3 text-sm text-destructive">{gridError}</p>}
      <DataGrid<SyncMonitorRow> columns={columns} fetcher={fetcher} getRowId={(row) => row.id} reloadKey={reloadKey} enableColumnToggle searchPlaceholder="Ürün adı veya SKU ara…" defaultSort={[{ id: "pendingAt", desc: true }]} defaultColumnVisibility={{ poolUpdatedAt: true, attempts: false, nextRetryAt: true, lastPrice: false, lastStock: false }} activeFilterCount={Object.values(applied.current).filter(Boolean).length}
        onApplyFilters={() => { applied.current = { ...filters }; setReloadKey((key) => key + 1); }}
        onClearFilters={() => { applied.current = {}; setFilters({}); setReloadKey((key) => key + 1); }}
        filtersSlot={<div className="space-y-4"><div><Label htmlFor="monitor-state">Durum</Label><select id="monitor-state" className={`${selectClass} mt-1`} value={filters.state ?? ""} onChange={(e) => setFilters({ ...filters, state: e.target.value })}><option value="">Tüm durumlar</option>{Object.entries(states).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div><Label htmlFor="monitor-feed">Kaynak feed</Label><select id="monitor-feed" className={`${selectClass} mt-1`} value={filters.feedId ?? ""} onChange={(e) => setFilters({ ...filters, feedId: e.target.value })}><option value="">Tüm feedler</option>{overview?.feeds.map((feed) => <option key={feed.id} value={feed.id}>{feed.name}</option>)}</select></div><div><Label htmlFor="monitor-from">Başlangıç tarihi</Label><Input id="monitor-from" type="date" value={filters.from ?? ""} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></div><div><Label htmlFor="monitor-to">Bitiş tarihi</Label><Input id="monitor-to" type="date" min={filters.from} value={filters.to ?? ""} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></div><p className="text-xs text-muted-foreground">Tarih aralığı havuz kaydının güncellenme zamanını süzer (Türkiye saati).</p></div>}
      />
    </CardContent></Card>
    {selectedRun && <RunDetails key={selectedRun.id} channelId={channelId} run={selectedRun} onClose={() => setSelectedRun(null)} />}
    <Offcanvas open={productId !== null} onClose={() => setProductId(null)} title="Ürün senkronizasyon geçmişi">
      {historyLoading ? <p className="text-sm text-muted-foreground">Kayıtlar yükleniyor…</p> : historyError ? <p role="alert" className="text-sm text-destructive">{historyError}</p> : !history ? <p className="text-sm text-muted-foreground">Kayıt yok.</p> : <div className="space-y-5"><div><h4 className="break-words font-semibold">{history.product.name}</h4><p className="mt-1 text-xs text-muted-foreground">SKU: {history.product.sku ?? "—"} · {history.product.feedName ?? "Kaynak yok"}</p><div className="mt-2"><StateBadge state={history.product.state} /></div></div><section><h4 className="mb-3 text-sm font-semibold">Mevcut kayıttaki zamanlar</h4><ol className="space-y-3 border-l pl-4 text-xs">{[{ title: "Havuz kaydı güncellendi", at: history.product.poolUpdatedAt }, { title: "Gönderim kuyruğuna alındı", at: history.product.pendingAt }, { title: "Son başarısız deneme", at: history.product.lastAttemptAt }, { title: "Son başarılı gönderim", at: history.product.lastSentAt }, { title: "Tekrar denemeye uygun zaman", at: history.product.nextRetryAt }].map((event) => <li key={event.title}><p className="font-medium">{event.title}</p><p className="mt-0.5 text-muted-foreground">{date(event.at)}</p></li>)}</ol><p className="mt-3 text-xs text-muted-foreground">Bu zamanlar ayrı kayıtlardır; aynı XML değişikliğinin uçtan uca izi değildir. Tekrar deneme zamanı kesin gönderim saati değildir.</p>{!!history.product.fields?.length && <p className="mt-2 text-xs">İzin verilen alanlar: {history.product.fields.map((field) => fieldLabels[field] ?? field).join(", ")}</p>}</section><section><h4 className="mb-3 text-sm font-semibold">Gönderim kayıtları · son 14 gün</h4>{!history.events.length ? <p className="text-xs text-muted-foreground">Kayıt yok.</p> : <ol className="space-y-4 border-l pl-4">{history.events.map((event) => <li key={event.id} className="text-xs"><p className="font-medium">{event.action === "sync" || event.action === "sync.success" || event.action === "price-stock" ? "Senkronizasyon" : event.action === "publish" ? "Yayınlama" : event.action === "stock-zero" ? "Stok sıfırlama" : event.action === "error" || event.action === "sync.error" ? "Gönderim hatası" : event.action}</p><p className="mt-1 text-muted-foreground">{date(event.at)} · {sourceLabels[event.source] ?? event.source}</p>{event.note && <p className="mt-1 break-words">{event.note}</p>}<p className="mt-1 text-muted-foreground">Fiyat: {event.price ?? "Kayıt yok"} · Stok: {event.stock ?? "Kayıt yok"}</p></li>)}</ol>}</section></div>}
    </Offcanvas>
  </div>;
}
