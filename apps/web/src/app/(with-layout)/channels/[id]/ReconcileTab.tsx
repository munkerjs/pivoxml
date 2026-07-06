"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReconcileSummary, ReconcileItemRow } from "@velocity/db";
import { FlaskConical, Play, Radar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { startReconcileScan, getReconcileStatus, fetchReconcileGrid } from "./reconcileActions";

const tl = (v: string | number | null | undefined) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }); };
const pct = (v: string | number | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : `%${n.toFixed(1)}`; };
type Filt = "all" | "matched" | "siteonly" | "loss";

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return <div className="rounded-lg border bg-card px-4 py-3"><div className="text-xs text-muted-foreground">{label}</div><div className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{value}</div></div>;
}

export function ReconcileTab({ channelId }: { channelId: string }) {
  const [sum, setSum] = React.useState<ReconcileSummary | null>(null);
  const [filt, setFilt] = React.useState<Filt>("all");
  const [reloadKey, setReloadKey] = React.useState(0);

  const refresh = React.useCallback(async () => { setSum(await getReconcileStatus(channelId)); }, [channelId]);
  React.useEffect(() => { refresh(); }, [refresh]);
  React.useEffect(() => {
    if (sum?.status !== "running") return;
    const t = setInterval(async () => { const s = await getReconcileStatus(channelId); setSum(s); if (s?.status !== "running") { setReloadKey((k) => k + 1); } }, 5000);
    return () => clearInterval(t);
  }, [sum?.status, channelId]);

  const start = async () => {
    const r = await startReconcileScan(channelId);
    if (r.ok) { toast.success("Tam tarama başladı (arka planda). Worker açık olmalı."); refresh(); }
    else toast.error(r.error ?? "Başlatılamadı");
  };

  const fetcher = React.useCallback((q: DataGridQuery) => fetchReconcileGrid(channelId, q, {
    onlyMatched: filt === "matched", onlySiteOnly: filt === "siteonly", onlyLoss: filt === "loss",
  }), [channelId, filt]);

  const columns = React.useMemo<ColumnDef<ReconcileItemRow, unknown>[]>(() => [
    { accessorKey: "wooName", header: "Woo Ürünü", cell: ({ row }) => <span className="block max-w-[240px] truncate">{row.original.wooName}</span> },
    { accessorKey: "feedName", header: "Havuz Ürünü", enableSorting: false, cell: ({ row }) => row.original.matched ? <span className="block max-w-[220px] truncate text-muted-foreground">{row.original.feedName ?? "—"}</span> : <Badge variant="outline">havuzda yok</Badge> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
    { accessorKey: "wooPrice", header: "Site Fiyatı", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.wooPrice)}</span> },
    { accessorKey: "costTry", header: "Net Maliyet", cell: ({ row }) => <span className="tabular-nums" title={row.original.listTry ? `Liste: ${tl(row.original.listTry)}` : undefined}>{tl(row.original.costTry)}</span> },
    { accessorKey: "marginPct", header: "Mevcut Marj", cell: ({ row }) => { const m = row.original.marginPct == null ? null : Number(row.original.marginPct); return <span className={`tabular-nums font-semibold ${m == null ? "text-muted-foreground" : m < 0 ? "text-destructive" : m < 10 ? "text-amber-600" : "text-emerald-600"}`}>{pct(row.original.marginPct)}</span>; } },
    { accessorKey: "wooStock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.wooStock ?? "—"}</span> },
  ], []);

  const filters = (["all", "matched", "siteonly", "loss"] as Filt[]).map((k) => ({ k, label: { all: "Tümü", matched: "Eşleşen", siteonly: "Havuzda Yok", loss: "Zararına" }[k] }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-start gap-3">
          <FlaskConical className="mt-0.5 size-5 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold text-amber-700 dark:text-amber-400">TEST MODU — Kuru Çalışma</div>
            <p className="text-sm text-muted-foreground">Woo&apos;dan <strong>yalnız okunur</strong>, havuzla SKU&apos;dan eşleştirilir, <strong>hiçbir veri değişmez</strong>. Tam tarama arka planda tüm ürünleri işler (worker açık olmalı).</p>
          </div>
        </div>
        <Button onClick={start} disabled={sum?.status === "running"}><Play className="size-4" /> {sum?.status === "running" ? "Taranıyor…" : "Tam Tarama Başlat"}</Button>
      </div>

      {sum?.status === "running" && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Radar className="size-4 animate-pulse" /> Tarama sürüyor — Woo&apos;dan tüm ürünler okunuyor. Bitince sonuçlar aşağıda görünecek (5 sn&apos;de bir güncellenir).</p>}
      {sum?.status === "error" && <p className="text-sm text-destructive">Tarama hatası: {sum.error}</p>}

      {sum?.status === "done" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Toplam Woo Ürünü" value={(sum.total ?? 0).toLocaleString("tr-TR")} />
            <Stat label="Havuzda Eşleşen" value={(sum.matched ?? 0).toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Havuzda Yok" value={(sum.siteOnly ?? 0).toLocaleString("tr-TR")} tone="text-muted-foreground" />
            <Stat label="Kârlı" value={(sum.profitable ?? 0).toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Zarar / Düşük" value={(sum.loss ?? 0).toLocaleString("tr-TR")} tone={(sum.loss ?? 0) > 0 ? "text-destructive" : ""} />
            <Stat label="Medyan Marj" value={pct(sum.medianMarginPct ?? null)} tone={(sum.medianMarginPct ?? 0) < 0 ? "text-destructive" : (sum.medianMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
          </div>
          <p className="text-xs text-muted-foreground">Net maliyet = havuz liste × tedarikçi iskontoları (iskonto yoksa = liste = XML fiyatı). Ortalama %{sum.avgMarginPct?.toFixed(1) ?? "—"} (aşırı-kârlılardan şişebilir; medyan daha temsili). Son tarama: {sum.finishedAt ? new Date(sum.finishedAt).toLocaleString("tr-TR") : "—"}.</p>

          <div className="flex flex-wrap gap-1.5">
            {filters.map((f) => <Button key={f.k} size="sm" variant={filt === f.k ? "secondary" : "ghost"} onClick={() => { setFilt(f.k); setReloadKey((k) => k + 1); }}>{f.label}</Button>)}
          </div>
          <DataGrid<ReconcileItemRow> columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reloadKey} searchPlaceholder="Ürün adı / SKU ara…" />
        </>
      )}

      {!sum || sum.status === "idle" ? <p className="text-sm text-muted-foreground">Henüz tarama yapılmadı. &quot;Tam Tarama Başlat&quot; ile sitedeki tüm ürünleri havuzla eşleştirip kârlılık tablosunu çıkarın.</p> : null}
    </div>
  );
}
