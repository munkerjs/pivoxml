"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  BarChart3, TrendingUp, Trophy, PackageX, AlertTriangle, ArrowUpDown,
  ShoppingCart, Receipt, Wallet, Boxes, Loader2, RefreshCw, ExternalLink,
  Store, Globe, PieChart, Coins,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { getSalesReport, type SalesReport, type SalesChannelOpt } from "./actions";

const PERIODS = [
  { days: 7, label: "7 gün" },
  { days: 30, label: "30 gün" },
  { days: 90, label: "90 gün" },
  { days: 180, label: "180 gün" },
  { days: 365, label: "1 yıl" },
] as const;

const money = (n: number, cur: string) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: cur || "TRY", maximumFractionDigits: 0 }).format(n);
const nf = (n: number) => n.toLocaleString("tr-TR");

export default function SalesReportClient({ channels }: { channels: SalesChannelOpt[] }) {
  const [selected, setSelected] = React.useState<string[]>(channels.map((c) => c.id));
  const [mode, setMode] = React.useState<"preset" | "custom">("preset");
  const [days, setDays] = React.useState<number>(30);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [report, setReport] = React.useState<SalesReport | null>(null);

  const sites = channels.filter((c) => c.kind === "site");
  const markets = channels.filter((c) => c.kind === "marketplace");

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const setGroup = (ids: string[], on: boolean) =>
    setSelected((s) => (on ? [...new Set([...s, ...ids])] : s.filter((x) => !ids.includes(x))));

  async function run() {
    if (selected.length === 0) { toast.error("En az bir kanal seçin."); return; }
    if (mode === "custom" && (!from || !to)) { toast.error("Başlangıç ve bitiş tarihi seçin."); return; }
    if (mode === "custom" && from > to) { toast.error("Başlangıç tarihi bitişten büyük olamaz."); return; }
    setLoading(true);
    try {
      const r = await getSalesReport(mode === "custom" ? { channelIds: selected, from, to } : { channelIds: selected, days });
      setReport(r);
      if (r.channelErrors.length) r.channelErrors.forEach((e) => toast.warning(`${e.name}: ${e.error}`));
    } catch (e) {
      toast.error((e as Error).message || "Rapor alınamadı.");
    } finally {
      setLoading(false);
    }
  }

  if (channels.length === 0) {
    return (
      <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">
        Aktif bağlı kanalınız yok. <Link href="/channels" className="text-primary hover:underline">Siteler</Link> veya <Link href="/marketplaces" className="text-primary hover:underline">Pazaryeri</Link>&apos;nden ekleyip bağlantıyı aktif edin.
        <p className="mt-2 text-xs">Not: SmartStore siparişlerinde ürün-bazlı satış verisi API&apos;den gelmediği için o kanallar kapsam dışıdır.</p>
      </CardContent></Card>
    );
  }

  const ChannelGroup = ({ title, Icon, list }: { title: string; Icon: typeof Store; list: SalesChannelOpt[] }) => {
    if (list.length === 0) return null;
    const ids = list.map((c) => c.id);
    const allOn = ids.every((id) => selected.includes(id));
    return (
      <div>
        <div className="mb-2 flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" />
          <p className="text-sm font-medium">{title}</p>
          <button type="button" onClick={() => setGroup(ids, !allOn)} className="text-xs text-primary hover:underline">
            {allOn ? "Hiçbiri" : "Tümü"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {list.map((c) => {
            const on = selected.includes(c.id);
            return (
              <button key={c.id} type="button" onClick={() => toggle(c.id)}
                className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:border-primary/40"}`}>
                {c.name}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Kontroller */}
      <Card>
        <CardContent className="space-y-4 pt-6">
          <ChannelGroup title="Siteler" Icon={Globe} list={sites} />
          <ChannelGroup title="Pazaryerleri" Icon={Store} list={markets} />
          <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">Dönem</p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border p-0.5">
                  {PERIODS.map((p) => (
                    <button key={p.days} type="button" onClick={() => { setMode("preset"); setDays(p.days); }}
                      className={`rounded-md px-3 py-1.5 text-sm transition-colors ${mode === "preset" && days === p.days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className={`inline-flex items-center gap-1.5 rounded-lg border p-1 ${mode === "custom" ? "border-primary bg-primary/5" : ""}`}>
                  <Input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setMode("custom"); }} className="h-8 w-[9.5rem]" />
                  <span className="text-xs text-muted-foreground">→</span>
                  <Input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setMode("custom"); }} className="h-8 w-[9.5rem]" />
                </div>
              </div>
            </div>
            <Button onClick={run} disabled={loading}>
              {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              {report ? "Yenile" : "Getir"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading && !report && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin" /> Siparişler canlı çekiliyor…
        </div>
      )}

      {report && <Results report={report} loading={loading} />}
    </div>
  );
}

function Results({ report, loading }: { report: SalesReport; loading: boolean }) {
  const cur = report.currency;
  const kpis = [
    { label: "Ciro", value: money(report.kpis.revenue, cur), icon: Wallet, tint: "text-emerald-600" },
    { label: "Tahmini Kâr", value: report.kpis.profit != null ? money(report.kpis.profit, cur) : "—", icon: Coins, tint: "text-teal-600" },
    { label: "Sipariş", value: nf(report.kpis.orders), icon: Receipt, tint: "text-sky-600" },
    { label: "Ortalama Sepet", value: money(report.kpis.aov, cur), icon: ShoppingCart, tint: "text-violet-600" },
    { label: "Satılan Adet", value: nf(report.kpis.units), icon: Boxes, tint: "text-amber-600" },
  ];
  const dayMax = Math.max(1, ...report.daily.map((d) => d.revenue));
  const chMax = Math.max(1, ...report.byChannel.map((c) => c.revenue));
  const srcTotal = Math.max(1, report.bySource.reduce((s, x) => s + x.revenue, 0));
  const srcLabel = (s: string) => (s === "manual" ? "Manuel ürünler" : s === "feed" ? "Feed / havuz ürünleri" : "Eşleşmeyen");
  const srcTint = (s: string) => (s === "manual" ? "bg-violet-500" : s === "feed" ? "bg-sky-500" : "bg-muted-foreground/40");

  return (
    <div className={`space-y-6 ${loading ? "pointer-events-none opacity-60" : ""}`}>
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{report.meta.label}</span> · {report.meta.channels} kanal · {report.meta.from} → {report.meta.to}
      </p>
      {report.meta.capped && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700">
          Sipariş sayısı yüksek — her kanaldan en fazla 1000 sipariş okundu; toplamlar bu tavana göre olabilir.
        </p>
      )}

      {/* KPI kartları */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label}>
              <CardContent className="flex items-center justify-between gap-3 py-5">
                <div>
                  <p className="text-sm text-muted-foreground">{k.label}</p>
                  <p className="text-2xl font-bold tabular-nums">{k.value}</p>
                </div>
                <div className={`flex size-11 items-center justify-center rounded-xl bg-muted/50 ${k.tint}`}><Icon className="size-5" /></div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Ciro trendi */}
      {report.daily.length > 0 && (
        <Card>
          <CardContent className="pt-6">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><TrendingUp className="size-4 text-primary" /> Günlük Ciro</h3>
            <div className="flex h-32 items-end gap-1">
              {report.daily.map((d) => (
                <div key={d.date} className="group relative flex-1" title={`${d.date} · ${money(d.revenue, cur)} · ${d.orders} sipariş`}>
                  <div className="w-full rounded-t bg-primary/70 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(2, (d.revenue / dayMax) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>{report.daily[0]?.date}</span><span>{report.daily[report.daily.length - 1]?.date}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Kanal + kaynak kırılımı */}
      <div className="grid gap-4 lg:grid-cols-2">
        {report.byChannel.length > 0 && (
          <Card>
            <CardContent className="pt-6">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><BarChart3 className="size-4 text-primary" /> Kanal Kırılımı</h3>
              <div className="space-y-3">
                {report.byChannel.map((c) => (
                  <div key={c.id}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-1.5 truncate">
                        {c.kind === "marketplace" ? <Store className="size-3.5 text-muted-foreground" /> : <Globe className="size-3.5 text-muted-foreground" />}
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="shrink-0 tabular-nums font-medium">{money(c.revenue, cur)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(c.revenue / chMax) * 100}%` }} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{nf(c.orders)} sipariş · {nf(c.units)} adet</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {report.bySource.length > 0 && (
          <Card>
            <CardContent className="pt-6">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><PieChart className="size-4 text-primary" /> Ürün Kaynağına Göre Ciro</h3>
              <div className="mb-4 flex h-3 w-full overflow-hidden rounded-full">
                {report.bySource.map((s) => (
                  <div key={s.source} className={srcTint(s.source)} style={{ width: `${(s.revenue / srcTotal) * 100}%` }} title={`${srcLabel(s.source)}: ${money(s.revenue, cur)}`} />
                ))}
              </div>
              <div className="space-y-2">
                {report.bySource.map((s) => (
                  <div key={s.source} className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2">
                      <span className={`size-2.5 rounded-full ${srcTint(s.source)}`} />
                      {srcLabel(s.source)}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {money(s.revenue, cur)} · %{Math.round((s.revenue / srcTotal) * 100)}
                      {s.profit != null && <span className="ml-2 text-emerald-600">kâr {money(s.profit, cur)}</span>}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Grid tabları */}
      <Tabs defaultValue="best">
        <TabsList className="flex-wrap">
          <TabsTrigger value="best"><Trophy className="size-4" /> Çok Satanlar</TabsTrigger>
          <TabsTrigger value="profit"><BarChart3 className="size-4" /> En Kârlı</TabsTrigger>
          <TabsTrigger value="dead"><PackageX className="size-4" /> Satılmayan</TabsTrigger>
          <TabsTrigger value="low"><AlertTriangle className="size-4" /> Kritik Stok</TabsTrigger>
        </TabsList>

        <TabsContent value="best">
          <ReportTable
            rows={report.bestSellers}
            empty="Seçilen dönemde satış bulunamadı."
            searchOf={(r) => `${r.name} ${r.sku}`}
            defaultSort="units"
            columns={[
              { key: "name", label: "Ürün", render: (r) => <ProductCell name={r.name} sku={r.sku} mscId={r.mscId} /> },
              { key: "source", label: "Kaynak", render: (r) => <SourceBadge source={r.source} /> },
              { key: "units", label: "Satılan", align: "right", sortVal: (r) => r.units, render: (r) => nf(r.units) },
              { key: "revenue", label: "Ciro", align: "right", sortVal: (r) => r.revenue, render: (r) => money(r.revenue, cur) },
              { key: "profit", label: "Tahmini Kâr", align: "right", sortVal: (r) => r.profit ?? -Infinity, render: (r) => <ProfitCell v={r.profit} cur={cur} /> },
            ]}
          />
        </TabsContent>

        <TabsContent value="profit">
          <p className="mb-2 text-xs text-muted-foreground">Kâr = ürün cirosu − (net maliyet × satılan adet). Yalnız yayınlanan kartlarla eşleşen ürünler.</p>
          <ReportTable
            rows={report.bestSellers.filter((r) => r.matched)}
            empty="Kârı hesaplanabilen (kartla eşleşen) satış yok."
            searchOf={(r) => `${r.name} ${r.sku}`}
            defaultSort="profit"
            columns={[
              { key: "name", label: "Ürün", render: (r) => <ProductCell name={r.name} sku={r.sku} mscId={r.mscId} /> },
              { key: "units", label: "Satılan", align: "right", sortVal: (r) => r.units, render: (r) => nf(r.units) },
              { key: "revenue", label: "Ciro", align: "right", sortVal: (r) => r.revenue, render: (r) => money(r.revenue, cur) },
              { key: "profit", label: "Tahmini Kâr", align: "right", sortVal: (r) => r.profit ?? -Infinity, render: (r) => <ProfitCell v={r.profit} cur={cur} /> },
              { key: "margin", label: "Marj", align: "right", sortVal: (r) => (r.revenue > 0 ? (r.profit ?? 0) / r.revenue : -Infinity), render: (r) => (r.revenue > 0 && r.profit != null ? `%${Math.round((r.profit / r.revenue) * 100)}` : "—") },
            ]}
          />
        </TabsContent>

        <TabsContent value="dead">
          <p className="mb-2 text-xs text-muted-foreground">Yayında olup seçilen dönemde hiç satılmayan, eldeki stoğu bulunan ürünler.</p>
          <ReportTable
            rows={report.deadStock}
            empty="Bu dönemde satılmayan stoklu ürün yok. 👍"
            searchOf={(r) => `${r.name} ${r.sku}`}
            defaultSort="stock"
            columns={[
              { key: "name", label: "Ürün", render: (r) => <ProductCell name={r.name} sku={r.sku} mscId={r.mscId} /> },
              { key: "stock", label: "Stok", align: "right", sortVal: (r) => r.stock, render: (r) => nf(r.stock) },
            ]}
          />
        </TabsContent>

        <TabsContent value="low">
          <p className="mb-2 text-xs text-muted-foreground">Stoğu, belirlenen minimum stok seviyesinin altına inen yayınlanan ürünler.</p>
          <ReportTable
            rows={report.lowStock}
            empty="Kritik stok seviyesinde ürün yok. 👍"
            searchOf={(r) => `${r.name} ${r.sku}`}
            defaultSort="stock"
            sortDesc={false}
            columns={[
              { key: "name", label: "Ürün", render: (r) => <ProductCell name={r.name} sku={r.sku} mscId={r.mscId} /> },
              { key: "stock", label: "Stok", align: "right", sortVal: (r) => r.stock, render: (r) => <span className="font-medium text-red-600">{nf(r.stock)}</span> },
              { key: "minStock", label: "Min. Stok", align: "right", sortVal: (r) => r.minStock, render: (r) => nf(r.minStock) },
            ]}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ProductCell({ name, sku, mscId }: { name: string; sku: string; mscId: string | null }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0">
        <p className="truncate font-medium">{name}</p>
        {sku && <p className="text-xs text-muted-foreground">{sku}</p>}
      </div>
      {mscId && (
        <Link href={`/msc/${mscId}`} className="shrink-0 text-muted-foreground hover:text-primary" title="Ürün kartı">
          <ExternalLink className="size-3.5" />
        </Link>
      )}
    </div>
  );
}

function SourceBadge({ source }: { source: "manual" | "feed" | null }) {
  if (source === "manual") return <Badge variant="secondary" className="bg-violet-500/10 text-violet-600">Manuel</Badge>;
  if (source === "feed") return <Badge variant="secondary" className="bg-sky-500/10 text-sky-600">Feed</Badge>;
  return <span className="text-xs text-muted-foreground">eşleşme yok</span>;
}

function ProfitCell({ v, cur }: { v: number | null; cur: string }) {
  if (v == null) return <span className="text-xs text-muted-foreground">eşleşme yok</span>;
  return <span className={v >= 0 ? "text-emerald-600" : "text-red-600"}>{money(v, cur)}</span>;
}

// ————————————————————————————————————————————————————————————————
// Aranabilir + sıralanabilir statik tablo (rapor sonuçları için)
// ————————————————————————————————————————————————————————————————
interface Col<T> { key: string; label: string; align?: "right"; render: (r: T) => React.ReactNode; sortVal?: (r: T) => number }

function ReportTable<T>({ rows, columns, searchOf, empty, defaultSort, sortDesc = true }: {
  rows: T[]; columns: Col<T>[]; searchOf: (r: T) => string; empty: string; defaultSort?: string; sortDesc?: boolean;
}) {
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<{ key: string; desc: boolean } | null>(defaultSort ? { key: defaultSort, desc: sortDesc } : null);

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = needle ? rows.filter((r) => searchOf(r).toLowerCase().includes(needle)) : rows.slice();
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sortVal) {
        const f = col.sortVal;
        out = out.slice().sort((a, b) => (sort.desc ? f(b) - f(a) : f(a) - f(b)));
      }
    }
    return out;
  }, [rows, q, sort, columns, searchOf]);

  const clickSort = (col: Col<T>) => {
    if (!col.sortVal) return;
    setSort((s) => (s?.key === col.key ? { key: col.key, desc: !s.desc } : { key: col.key, desc: true }));
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="max-w-xs" />
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c) => (
                  <TableHead key={c.key} className={c.align === "right" ? "text-right" : ""}>
                    {c.sortVal ? (
                      <button type="button" onClick={() => clickSort(c)} className={`inline-flex items-center gap-1 hover:text-foreground ${c.align === "right" ? "flex-row-reverse" : ""}`}>
                        {c.label} <ArrowUpDown className="size-3" />
                      </button>
                    ) : c.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow><TableCell colSpan={columns.length} className="py-10 text-center text-sm text-muted-foreground">{empty}</TableCell></TableRow>
              ) : (
                filtered.map((r, i) => (
                  <TableRow key={i}>
                    {columns.map((c) => (
                      <TableCell key={c.key} className={c.align === "right" ? "text-right tabular-nums" : "max-w-[420px]"}>{c.render(r)}</TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">{nf(filtered.length)} kayıt</p>
      </CardContent>
    </Card>
  );
}
