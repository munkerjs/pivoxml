"use client";
import React from "react";
import { Info, Loader2 } from "lucide-react";
import type { ResourceUsageRow } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { fetchResourceUsage, type UsageResult } from "./actions";

const nf = (n: number) => n.toLocaleString("tr-TR");
/** 1s 04dk / 12dk 30sn / 45sn */
const dur = (sec: number) => {
  const s = Math.round(sec);
  if (s < 60) return `${s} sn`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h} sa ${m} dk` : `${m} dk ${r} sn`;
};
const bytes = (b: number) => {
  if (b <= 0) return "—";
  const gb = b / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(0)} MB`;
};
const thr = (r: ResourceUsageRow) => (r.totalSec > 0 ? Math.round(r.products / r.totalSec) : 0);

const WINDOWS = [1, 3, 7, 14];

export function ResourceUsageClient({ initial }: { initial: UsageResult }) {
  const [data, setData] = React.useState(initial);
  const [days, setDays] = React.useState(14);
  const [tab, setTab] = React.useState<"tenant" | "feed">("tenant");
  const [loading, setLoading] = React.useState(false);

  const load = (d: number) => {
    setDays(d); setLoading(true);
    fetchResourceUsage(d).then(setData).finally(() => setLoading(false));
  };

  const cols = (withTenant: boolean): SimpleColumn<ResourceUsageRow>[] => [
    { id: "label", header: withTenant ? "Feed" : "Müşteri", sortValue: (r) => r.label, cell: (r) => (
      <div className="min-w-0">
        <div className="max-w-[240px] truncate font-medium">{r.label}</div>
        {withTenant && <div className="truncate text-[11px] text-muted-foreground">{r.tenantName ?? "—"}</div>}
      </div>
    ) },
    { id: "totalSec", header: "Toplam Süre", sortValue: (r) => r.totalSec, cell: (r) => <span className="font-medium tabular-nums">{dur(r.totalSec)}</span> },
    { id: "runs", header: "Çalıştırma", sortValue: (r) => r.runs, cell: (r) => (
      <span className="tabular-nums">{nf(r.runs)}{r.errorRuns > 0 && <Badge variant="destructive" className="ml-1.5">{r.errorRuns} hata</Badge>}</span>
    ) },
    { id: "avg", header: "Ort. Süre", sortValue: (r) => (r.runs ? r.totalSec / r.runs : 0), cell: (r) => <span className="tabular-nums text-muted-foreground">{r.runs ? dur(r.totalSec / r.runs) : "—"}</span> },
    { id: "products", header: "Okunan Ürün", sortValue: (r) => r.products, cell: (r) => <span className="tabular-nums">{nf(r.products)}</span> },
    { id: "bytes", header: "İndirilen", sortValue: (r) => r.bytes, cell: (r) => <span className="tabular-nums">{bytes(r.bytes)}</span> },
    { id: "thr", header: "Verim", sortValue: thr, cell: (r) => <span className="tabular-nums text-muted-foreground">{thr(r) ? `${nf(thr(r))} ürün/sn` : "—"}</span> },
    { id: "last", header: "Son Çalışma", sortValue: (r) => (r.lastRunAt ? new Date(r.lastRunAt).getTime() : 0), cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{r.lastRunAt ? new Date(r.lastRunAt).toLocaleString("tr-TR") : "—"}</span> },
  ];

  const rows = tab === "tenant" ? data.tenants : data.feeds;
  const totalSec = rows.reduce((a, r) => a + r.totalSec, 0);
  const totalProducts = rows.reduce((a, r) => a + r.products, 0);
  const totalBytes = rows.reduce((a, r) => a + r.bytes, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-700 dark:text-sky-400">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          <strong>Feed başına CPU/RAM ölçülemez</strong> — worker tek bir Node süreci ve aynı anda birkaç feed&apos;i
          aynı bellek/işlemci havuzunda çalıştırır; bir işe bellek/CPU atfetmek uydurma sayı olurdu. Bunun yerine
          gerçekten ölçülen maliyet göstergeleri: <strong>süre</strong> (en dürüst ölçüt), okunan ürün, indirilen bayt.
          {" "}Çalıştırma kayıtları <strong>14 gün</strong> saklandığı için rapor en fazla son 14 günü kapsar.
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as "tenant" | "feed")}>
          <TabsList>
            <TabsTrigger value="tenant">Müşteriye Göre <Badge variant="secondary" className="ml-1.5">{data.tenants.length}</Badge></TabsTrigger>
            <TabsTrigger value="feed">Feed&apos;e Göre <Badge variant="secondary" className="ml-1.5">{data.feeds.length}</Badge></TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-1">
          {loading && <Loader2 className="mr-1 size-4 animate-spin text-muted-foreground" />}
          {WINDOWS.map((d) => (
            <Button key={d} size="sm" variant={days === d ? "default" : "outline"} disabled={loading} onClick={() => load(d)}>
              {d} gün
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="py-4"><div className="text-xs text-muted-foreground">Toplam işlem süresi</div><div className="text-xl font-bold tabular-nums">{dur(totalSec)}</div></CardContent></Card>
        <Card><CardContent className="py-4"><div className="text-xs text-muted-foreground">Okunan ürün</div><div className="text-xl font-bold tabular-nums">{nf(totalProducts)}</div></CardContent></Card>
        <Card><CardContent className="py-4"><div className="text-xs text-muted-foreground">İndirilen veri</div><div className="text-xl font-bold tabular-nums">{bytes(totalBytes)}</div></CardContent></Card>
      </div>

      <Card><CardContent className="pt-6">
        <SimpleGrid<ResourceUsageRow>
          rows={rows}
          columns={cols(tab === "feed")}
          getRowId={(r) => r.key}
          searchText={(r) => `${r.label} ${r.tenantName ?? ""}`}
          emptyText="Bu aralıkta çalıştırma kaydı yok."
        />
      </CardContent></Card>
    </div>
  );
}
