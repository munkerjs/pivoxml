"use client";
import React, { useMemo, useState } from "react";
import { LineChart as LineIcon, Table as TableIcon } from "lucide-react";
import type { ProductHistoryRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SimpleGrid, type SimpleColumn } from "@/components/Common/SimpleGrid";
import { fmtPrice, currencySymbol } from "@/lib/feeds/format";

const fmtDate = (d: Date | string) => new Date(d).toLocaleString("tr-TR");
const fmtDay = (d: Date | string) => new Date(d).toLocaleDateString("tr-TR");

function LineChart({ data, color, valueFmt }: { data: { t: number; v: number }[]; color: string; valueFmt: (n: number) => string }) {
  const [hi, setHi] = useState<number | null>(null);
  const w = 960, h = 220, pad = 44;
  if (data.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">Veri yok</p>;
  const xs = data.map((d) => d.t), ys = data.map((d) => d.v);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const sx = (t: number) => pad + (maxX === minX ? (w - 2 * pad) / 2 : ((t - minX) / (maxX - minX)) * (w - 2 * pad));
  const sy = (v: number) => (h - pad) - (maxY === minY ? (h - 2 * pad) / 2 : ((v - minY) / (maxY - minY)) * (h - 2 * pad));
  const pts = data.map((d) => `${sx(d.t)},${sy(d.v)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ color }}>
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} className="stroke-border" />
      <line x1={pad} y1={pad} x2={pad} y2={h - pad} className="stroke-border" />
      <text x={pad - 6} y={sy(maxY) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">{valueFmt(maxY)}</text>
      <text x={pad - 6} y={sy(minY) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">{valueFmt(minY)}</text>
      <text x={pad} y={h - pad + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">{fmtDay(new Date(minX))}</text>
      <text x={w - pad} y={h - pad + 16} textAnchor="end" className="fill-muted-foreground text-[11px]">{fmtDay(new Date(maxX))}</text>
      {data.length > 1 && <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={2.5} />}
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={sx(d.t)} cy={sy(d.v)} r={hi === i ? 5 : 3.5} fill="currentColor" />
          <circle cx={sx(d.t)} cy={sy(d.v)} r={14} fill="transparent" style={{ cursor: "pointer" }}
            onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi((c) => (c === i ? null : c))} />
        </g>
      ))}
      {hi != null && (() => {
        const d = data[hi]; const x = sx(d.t); const y = sy(d.v);
        const bw = 132, bh = 38; const bx = Math.min(Math.max(x - bw / 2, 2), w - bw - 2); const by = Math.max(y - bh - 12, 2);
        return (
          <g pointerEvents="none">
            <line x1={x} y1={pad} x2={x} y2={h - pad} className="stroke-border" strokeDasharray="3 3" />
            <rect x={bx} y={by} width={bw} height={bh} rx={6} className="fill-popover stroke-border" />
            <text x={bx + 8} y={by + 16} className="fill-foreground text-[12px] font-semibold">{valueFmt(d.v)}</text>
            <text x={bx + 8} y={by + 30} className="fill-muted-foreground text-[11px]">{fmtDate(new Date(d.t))}</text>
          </g>
        );
      })()}
    </svg>
  );
}

export function ProductStats({ history, currency, currentPrice, currentStock }: {
  history: ProductHistoryRow[]; currency: string | null; currentPrice: string | null; currentStock: number | null;
}) {
  const [view, setView] = useState<"chart" | "grid">("chart");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filtered = useMemo(() => {
    const f = from ? new Date(from).getTime() : -Infinity;
    const t = to ? new Date(to).getTime() + 86400000 : Infinity;
    return history.filter((h) => { const ts = new Date(h.recordedAt).getTime(); return ts >= f && ts < t; });
  }, [history, from, to]);

  const asc = useMemo(() => [...filtered].sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()), [filtered]);
  const priceData = asc.map((h) => ({ t: new Date(h.recordedAt).getTime(), v: parseFloat(h.price ?? "") })).filter((d) => !isNaN(d.v));
  const stockData = asc.map((h) => ({ t: new Date(h.recordedAt).getTime(), v: h.stock ?? 0 }));
  const sym = currencySymbol(currency);
  const prices = priceData.map((d) => d.v);

  const columns: SimpleColumn<ProductHistoryRow>[] = [
    { id: "date", header: "Tarih", sortValue: (h) => new Date(h.recordedAt).getTime(), cell: (h) => fmtDate(h.recordedAt) },
    { id: "price", header: "Fiyat", sortValue: (h) => parseFloat(h.price ?? "") || 0, cell: (h) => fmtPrice(h.price, currency) },
    { id: "stock", header: "Stok", sortValue: (h) => h.stock ?? 0, cell: (h) => h.stock ?? "—" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><Label className="text-xs">Başlangıç</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-40" /></div>
          <div className="space-y-1"><Label className="text-xs">Bitiş</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-40" /></div>
          {(from || to) && <Button variant="ghost" size="sm" onClick={() => { setFrom(""); setTo(""); }}>Temizle</Button>}
        </div>
        <div className="flex rounded-md border p-0.5">
          <Button variant={view === "chart" ? "secondary" : "ghost"} size="sm" onClick={() => setView("chart")}><LineIcon className="size-4" /> Grafik</Button>
          <Button variant={view === "grid" ? "secondary" : "ghost"} size="sm" onClick={() => setView("grid")}><TableIcon className="size-4" /> Tablo</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat label="Güncel Fiyat" value={fmtPrice(currentPrice, currency)} />
        <Stat label="En Düşük" value={prices.length ? `${Math.min(...prices).toFixed(2)} ${sym}` : "—"} />
        <Stat label="En Yüksek" value={prices.length ? `${Math.max(...prices).toFixed(2)} ${sym}` : "—"} />
        <Stat label="Güncel Stok" value={currentStock ?? "—"} />
      </div>

      {view === "chart" ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-1"><CardTitle className="text-sm">Fiyat Değişimi</CardTitle></CardHeader>
            <CardContent><LineChart data={priceData} color="var(--color-primary, #2563eb)" valueFmt={(n) => `${n.toFixed(2)} ${sym}`} /></CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1"><CardTitle className="text-sm">Stok Değişimi</CardTitle></CardHeader>
            <CardContent><LineChart data={stockData} color="#0ea5e9" valueFmt={(n) => `${Math.round(n)} adet`} /></CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="pt-4">
            <SimpleGrid rows={[...asc].reverse()} getRowId={(h) => h.id} columns={columns} emptyText="Kayıt yok." />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-md border bg-muted/30 px-3 py-2"><div className="text-xs text-muted-foreground">{label}</div><div className="font-medium">{value ?? "—"}</div></div>;
}
