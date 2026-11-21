"use client";
// Satış Analizleri: sipariş havuzundaki TÜM siparişler (tarih + isteğe bağlı site süzgeci).
// Özet + günlük grafik + en çok satanlar / satılmayanlar / site-kaynak kırılımı + ürün detay grafiği + Excel/PDF + rakip takibi.
import React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ExternalLink, FileSpreadsheet, FileText, ImageOff, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import type { SalesProductRow, UnsoldProductRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { lastNDays, thisMonth, marginPct, changePct, bucketSeries, type DayRange } from "@/lib/reports/salesRange";
import { SOURCE_LABEL } from "@/lib/reports/salesExport";
import { LineChart } from "./LineChart";
import { ProductDetailModal } from "./ProductDetailModal";
import { TrackModal } from "./TrackModal";
import { getSalesOverview, fetchSalesProducts, fetchUnsoldProducts, type SalesOverview } from "./actions";

const money = (v: number) => `₺${(v || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
const nf = (v: number) => (v || 0).toLocaleString("tr-TR");
const PRESETS = [
  { key: "7", label: "7 gün", range: () => lastNDays(7) },
  { key: "30", label: "30 gün", range: () => lastNDays(30) },
  { key: "month", label: "Bu ay", range: () => thisMonth() },
  { key: "90", label: "90 gün", range: () => lastNDays(90) },
  { key: "365", label: "1 yıl", range: () => lastNDays(365) },
] as const;
type Metric = "revenue" | "orders" | "profit";
type Tab = "best" | "unsold" | "groups";

export default function SalesReportClient({ channels, initial }: {
  channels: { id: string; name: string; type: string }[];
  initial: { range: DayRange; channelId: string; preset: string };
}) {
  const [range, setRange] = React.useState<DayRange>(initial.range);
  const [preset, setPreset] = React.useState<string>(initial.preset);
  const [channelId, setChannelId] = React.useState(initial.channelId);
  const [data, setData] = React.useState<SalesOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [metric, setMetric] = React.useState<Metric>("revenue");
  const [tab, setTab] = React.useState<Tab>("best");
  const [inStockOnly, setInStockOnly] = React.useState(true);
  const [detail, setDetail] = React.useState<SalesProductRow | null>(null);
  const [track, setTrack] = React.useState<{ mscId: string; name: string } | null>(null);
  const [reload, setReload] = React.useState(0);
  const maxRef = React.useRef({ units: 0, revenue: 0 });

  // Adres çubuğu süzgeçleri taşır (paylaşılabilir/yenilemede kalır).
  React.useEffect(() => {
    const qs = new URLSearchParams({ from: range.from, to: range.to });
    if (channelId) qs.set("channel", channelId);
    window.history.replaceState(null, "", `?${qs.toString()}`);
  }, [range, channelId]);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      getSalesOverview({ ...range, channelId })
        .then((d) => { if (alive) setData(d); })
        .catch(() => { if (alive) toast.error("Rapor alınamadı. Sayfayı yenileyip tekrar deneyin."); })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    setReload((k) => k + 1);
    return () => { alive = false; clearTimeout(t); };
  }, [range, channelId]);

  const q = React.useMemo(() => ({ ...range, channelId }), [range, channelId]);
  const exportQs = new URLSearchParams({ from: range.from, to: range.to, ...(channelId ? { channel: channelId } : {}) }).toString();

  const s = data?.summary, p = data?.prev;
  const margin = s ? marginPct(s.profit, s.profitRevenue || s.revenue) : null;
  const series = React.useMemo(() => {
    const pts = (data?.daily ?? []).map((d) => ({ day: d.day, value: d[metric] }));
    return bucketSeries(pts, (a, b) => ({ day: a.day, value: a.value + b.value }));
  }, [data, metric]);

  const productColumns = React.useMemo<ColumnDef<SalesProductRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün", enableSorting: true, cell: ({ row }) => <ProductCell name={row.original.name} sku={row.original.sku} image={row.original.image} mscId={row.original.mscId} /> },
    { accessorKey: "sources", header: "Kanal", enableSorting: false, cell: ({ row }) => <div className="flex flex-wrap gap-1">{row.original.sources.map((x) => <Badge key={x} variant="outline" className="text-[10px]">{SOURCE_LABEL[x] ?? x}</Badge>)}</div> },
    { accessorKey: "units", header: "Adet", enableSorting: true, cell: ({ row }) => <Bar value={row.original.units} max={maxRef.current.units} label={nf(row.original.units)} cls="bg-sky-500" /> },
    { accessorKey: "orders", header: "Sipariş", enableSorting: true, cell: ({ row }) => <span className="tabular-nums">{nf(row.original.orders)}</span> },
    { accessorKey: "revenue", header: "Ciro", enableSorting: true, cell: ({ row }) => <Bar value={row.original.revenue} max={maxRef.current.revenue} label={money(row.original.revenue)} cls="bg-primary" /> },
    { accessorKey: "profit", header: "Net Kâr", enableSorting: true, cell: ({ row }) => row.original.profit == null ? <span className="text-xs text-muted-foreground" title="Kalem bir ürün kartına bağlı değil">hesaplanamadı</span> : <span className={`tabular-nums font-medium ${row.original.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{money(row.original.profit)}</span> },
    { id: "margin", header: "Marj", enableSorting: true, cell: ({ row }) => { const m = marginPct(row.original.profit, row.original.profitRevenue); return m == null ? "—" : <span className={`tabular-nums ${m < 0 ? "text-destructive" : ""}`}>%{m.toLocaleString("tr-TR")}</span>; } },
    { accessorKey: "cancelledUnits", header: "İptal/İade", enableSorting: true, cell: ({ row }) => row.original.cancelledUnits ? <span className="tabular-nums text-amber-600">{nf(row.original.cancelledUnits)}</span> : <span className="text-muted-foreground">—</span> },
    { accessorKey: "stock", header: "Stok", enableSorting: false, cell: ({ row }) => row.original.stock == null ? "—" : <span className="tabular-nums">{nf(row.original.stock)}</span> },
    { accessorKey: "lastSoldAt", header: "Son Satış", enableSorting: true, cell: ({ row }) => row.original.lastSoldAt ? new Date(row.original.lastSoldAt).toLocaleDateString("tr-TR") : "—" },
  ], []);

  const unsoldColumns = React.useMemo<ColumnDef<UnsoldProductRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün", enableSorting: true, cell: ({ row }) => <ProductCell name={row.original.name} sku={row.original.sku} image={row.original.image} mscId={row.original.mscId} /> },
    { accessorKey: "brand", header: "Marka", enableSorting: false, cell: ({ row }) => row.original.brand ?? "—" },
    { accessorKey: "stock", header: "Stok", enableSorting: true, cell: ({ row }) => <span className="tabular-nums">{nf(row.original.stock)}</span> },
    { accessorKey: "price", header: "Satış Fiyatı", enableSorting: true, cell: ({ row }) => row.original.price == null ? "—" : <span className="tabular-nums">{money(row.original.price)}</span> },
    { accessorKey: "sites", header: "Site", enableSorting: true, cell: ({ row }) => <span className="tabular-nums">{row.original.sites}</span> },
    { accessorKey: "publishedSince", header: "Yayında (ilk)", enableSorting: true, cell: ({ row }) => row.original.publishedSince ? new Date(row.original.publishedSince).toLocaleDateString("tr-TR") : "—" },
    { accessorKey: "lastSoldAt", header: "Son Satış", enableSorting: true, cell: ({ row }) => row.original.lastSoldAt ? new Date(row.original.lastSoldAt).toLocaleDateString("tr-TR") : <span className="text-muted-foreground">Hiç</span> },
  ], []);

  const fetchBest = React.useCallback(async (g: DataGridQuery) => {
    const page = await fetchSalesProducts(g, q);
    maxRef.current = { units: page.maxUnits, revenue: page.maxRevenue };
    return { rows: page.rows, total: page.total };
  }, [q]);
  const fetchUnsold = React.useCallback((g: DataGridQuery) => fetchUnsoldProducts(g, { ...q, inStockOnly }), [q, inStockOnly]);

  const applyPreset = (k: string) => { const pr = PRESETS.find((x) => x.key === k); if (pr) { setRange(pr.range()); setPreset(k); } };
  const setDate = (k: "from" | "to", v: string) => { if (!v) return; setRange((r) => ({ ...r, [k]: v })); setPreset("custom"); };

  return (
    <div className="space-y-4">
      {/* Süzgeçler */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 py-3">
          {PRESETS.map((x) => (
            <button key={x.key} type="button" onClick={() => applyPreset(x.key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${preset === x.key ? "bg-primary text-primary-foreground" : "border text-muted-foreground hover:bg-muted"}`}>{x.label}</button>
          ))}
          <div className="flex items-center gap-1.5">
            <Input type="date" value={range.from} max={range.to} onChange={(e) => setDate("from", e.target.value)} className="h-9 w-auto px-2 text-xs" aria-label="Başlangıç" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" value={range.to} min={range.from} onChange={(e) => setDate("to", e.target.value)} className="h-9 w-auto px-2 text-xs" aria-label="Bitiş" />
          </div>
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm" aria-label="Site">
            <option value="">Tüm siteler ve pazaryerleri</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="ml-auto flex gap-2">
            <Button asChild variant="outline" size="sm"><a href={`/api/reports/sales/export?${exportQs}`}><FileSpreadsheet className="size-4" /> Excel</a></Button>
            <Button asChild variant="outline" size="sm"><a href={`/print/sales-report?${exportQs}`} target="_blank" rel="noopener"><FileText className="size-4" /> PDF</a></Button>
          </div>
        </CardContent>
      </Card>

      {/* Özet */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Ciro" value={s ? money(s.revenue) : "—"} change={s && p ? changePct(s.revenue, p.revenue) : null} />
        <Kpi label="Sipariş" value={s ? nf(s.orders) : "—"} change={s && p ? changePct(s.orders, p.orders) : null} />
        <Kpi label="Satılan Adet" value={data ? nf(data.units) : "—"} change={data ? changePct(data.units, data.prevUnits) : null} />
        <Kpi label="Ortalama Sepet" value={s && s.orders ? money(s.revenue / s.orders) : "—"} change={s && p && s.orders && p.orders ? changePct(s.revenue / s.orders, p.revenue / p.orders) : null} />
        <Kpi label="Net Kâr" value={s ? money(s.profit) : "—"} sub={margin != null ? `%${margin.toLocaleString("tr-TR")} marj` : undefined} tone={s && s.profit < 0 ? "bad" : "good"} change={s && p ? changePct(s.profit, p.profit) : null} />
      </div>
      {data && <p className="text-xs text-muted-foreground">Karşılaştırma: önceki {data.prevRange.from} — {data.prevRange.to} dönemi. Ciro ve kâr yalnız gerçekleşen siparişlerden (Hazırlanıyor, Kargoda, Tamamlandı); bekleyen, iptal ve iade sayılmaz.</p>}
      {s && s.noProfitCount > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <strong>{nf(s.noProfitCount)}</strong> siparişin kârı hesaplanamadı: en az bir kalemi bir ürün kartına bağlı değil. Bu siparişler ciroda var, Net Kâr&apos;da yok; marj yalnız kârı bilinen siparişlerle hesaplanır.
        </p>
      )}

      {/* Grafik */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-base">{series.bucket === "day" ? "Günlük" : series.bucket === "week" ? "Haftalık" : "Aylık"} {metric === "revenue" ? "Ciro" : metric === "orders" ? "Sipariş" : "Net Kâr"}</CardTitle>
          <div className="flex gap-1">
            {([["revenue", "Ciro"], ["orders", "Sipariş"], ["profit", "Net Kâr"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setMetric(k)} className={`rounded px-2.5 py-1 text-xs font-medium ${metric === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {loading && !data ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
            : <LineChart points={series.points} bucket={series.bucket} format={metric === "orders" ? (v) => `${nf(v)} sipariş` : money} tone={metric === "profit" ? "emerald" : "primary"} />}
        </CardContent>
      </Card>

      {/* Tablolar */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap gap-1.5">
            {([["best", "En Çok Satanlar"], ["unsold", "Hiç Satılmayanlar"], ["groups", "Site ve Kaynak Kırılımı"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {tab === "best" && (
            <>
              <p className="mb-2 text-xs text-muted-foreground">Sipariş kalemlerinden ürün bazında toplam. Bir satıra tıklayın: o ürünün bu dönemdeki sipariş, adet ve ciro grafiği açılır.</p>
              <DataGrid<SalesProductRow>
                key="best" columns={productColumns} fetcher={fetchBest} getRowId={(r) => r.key} reloadKey={reload}
                enableColumnToggle enableSortMenu defaultSort={[{ id: "units", desc: true }]} searchPlaceholder="Ürün adı / SKU / barkod ara…"
                onRowClick={(r) => setDetail(r)}
                rowActions={(r) => [
                  { label: "Grafiği aç", onClick: () => setDetail(r) },
                  ...(r.mscId ? [{ label: "Fiyat takibine ekle", onClick: () => setTrack({ mscId: r.mscId!, name: r.name }) }, { label: "Ürün kartını aç", onClick: () => { window.open(`/msc/${r.mscId}`, "_blank", "noopener"); } }] : []),
                ]}
              />
            </>
          )}
          {tab === "unsold" && (
            <>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Seçili dönemde{channelId ? " bu sitede" : ""} yayında olup <strong>hiç satılmayan</strong> ürün kartları. Fiyat, görsel ya da açıklama gözden geçirilebilir.</p>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} /> Yalnız stoğu olanlar</label>
              </div>
              <DataGrid<UnsoldProductRow>
                key={`unsold-${inStockOnly}`} columns={unsoldColumns} fetcher={fetchUnsold} getRowId={(r) => r.mscId} reloadKey={reload}
                enableColumnToggle enableSortMenu defaultSort={[{ id: "stock", desc: true }]} searchPlaceholder="Ürün adı / SKU / barkod ara…"
                rowActions={(r) => [
                  { label: "Fiyat takibine ekle", onClick: () => setTrack({ mscId: r.mscId, name: r.name }) },
                  { label: "Ürün kartını aç", onClick: () => { window.open(`/msc/${r.mscId}`, "_blank", "noopener"); } },
                ]}
              />
            </>
          )}
          {tab === "groups" && (
            <div className="grid gap-4 lg:grid-cols-2">
              <GroupTable title="Sitelere / Pazaryerlerine Göre" rows={data?.byChannel ?? []} label={(r) => r.label} />
              <GroupTable title="Kaynağa Göre" rows={data?.bySource ?? []} label={(r) => SOURCE_LABEL[r.key] ?? r.label} />
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Net kâr = KDV hariç satış − maliyet − pazaryeri komisyonu − tahmini kargo (sipariş anında donar). Veriler <Link href="/channels/orders" className="text-primary hover:underline">Siparişler</Link> havuzundan gelir; havuz siteleri 30 dakikada bir senkronlar.</p>

      {detail && <ProductDetailModal row={detail} query={q} onClose={() => setDetail(null)} onTrack={(mscId, name) => setTrack({ mscId, name })} />}
      {track && <TrackModal mscId={track.mscId} name={track.name} onClose={() => setTrack(null)} />}
    </div>
  );
}

function ProductCell({ name, sku, image, mscId }: { name: string; sku: string | null; image: string | null; mscId: string | null }) {
  return (
    <div className="flex items-center gap-2.5">
      {image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt="" className="size-9 shrink-0 rounded border object-cover" loading="lazy" />
        : <div className="flex size-9 shrink-0 items-center justify-center rounded border bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>}
      <div className="min-w-0">
        <div className="flex items-center gap-1">
          <span className="line-clamp-1 font-medium">{name}</span>
          {mscId && <a href={`/msc/${mscId}`} target="_blank" rel="noopener noreferrer" title="Ürünü yeni sekmede aç" onClick={(e) => e.stopPropagation()} className="shrink-0 text-muted-foreground hover:text-primary"><ExternalLink className="size-3.5" /></a>}
        </div>
        {sku && <div className="text-xs text-muted-foreground">SKU: {sku}</div>}
      </div>
    </div>
  );
}

function Bar({ value, max, label, cls }: { value: number; max: number; label: string; cls: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="min-w-[92px]">
      <div className="text-right text-xs font-medium tabular-nums">{label}</div>
      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${cls}`} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function Kpi({ label, value, sub, tone, change }: { label: string; value: string; sub?: string; tone?: "good" | "bad"; change?: number | null }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-600" : ""}`}>{value}</div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {sub && <span>{sub}</span>}
        {change != null && (
          <span className={`inline-flex items-center gap-0.5 ${change >= 0 ? "text-emerald-600" : "text-destructive"}`} title="Önceki döneme göre">
            {change >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}%{Math.abs(change).toLocaleString("tr-TR")}
          </span>
        )}
      </div>
    </div>
  );
}

function GroupTable({ title, rows, label }: { title: string; rows: SalesOverview["byChannel"]; label: (r: SalesOverview["byChannel"][number]) => string }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <div className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">{title}</div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr><th className="px-3 py-1.5 font-medium">Ad</th><th className="px-3 py-1.5 text-right font-medium">Sipariş</th><th className="px-3 py-1.5 text-right font-medium">Ciro</th><th className="px-3 py-1.5 text-right font-medium">Komisyon</th><th className="px-3 py-1.5 text-right font-medium">Net Kâr</th><th className="px-3 py-1.5 text-right font-medium">Marj</th></tr>
        </thead>
        <tbody>
          {!rows.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">Veri yok.</td></tr>}
          {rows.map((r) => { const m = marginPct(r.profit, r.revenue); return (
            <tr key={r.key} className="border-t">
              <td className="px-3 py-1.5">{label(r)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{nf(r.count)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{money(r.revenue)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{r.commission ? money(r.commission) : "—"}</td>
              <td className={`px-3 py-1.5 text-right font-medium tabular-nums ${r.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{money(r.profit)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{m == null ? "—" : `%${m.toLocaleString("tr-TR")}`}</td>
            </tr>
          ); })}
        </tbody>
      </table>
    </div>
  );
}

