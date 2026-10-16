"use client";
// Genel Bakış > Satış Özeti: son 14 günün ciro / kâr / sipariş çubukları (bağımlılıksız SVG). Bugün marka renginde.
import * as React from "react";
import { SegmentedControl } from "@/components/v2/kit";

type Point = { day: string; revenue: number; profit: number; orders: number };
type Metric = "revenue" | "profit" | "orders";
const fmtTRY = (n: number) => "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 0 });
const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}M` : n >= 1_000 ? `${(n / 1_000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}B` : n.toLocaleString("tr-TR", { maximumFractionDigits: 0 }));
const DOW = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

export function SalesChart({ daily }: { daily: Point[] }) {
  const [metric, setMetric] = React.useState<Metric>("revenue");
  const [hover, setHover] = React.useState<number | null>(null);
  const vals = daily.map((d) => Math.max(0, d[metric]));
  const max = Math.max(1, ...vals);
  const total = vals.reduce((a, b) => a + b, 0);
  const fmt = (v: number) => (metric === "orders" ? v.toLocaleString("tr-TR") : fmtTRY(v));
  const H = 180, W = 100 / Math.max(1, daily.length);
  const ticks = [0, 0.5, 1].map((t) => max * t);
  const h = hover ?? daily.length - 1;
  const hd = daily[h];
  const color = metric === "profit" ? "var(--sev-success)" : metric === "orders" ? "var(--chart-1)" : "var(--chart-1)";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-xs text-muted-foreground">Son 14 gün toplam</div>
          <div className="text-[22px] leading-7 font-bold tabular-nums">{fmt(total)}</div>
          <div className="text-xs text-muted-foreground">Günlük ortalama {fmt(total / Math.max(1, daily.length))}</div>
        </div>
        <SegmentedControl aria-label="Grafik ölçüsü" size="sm" value={metric} onChange={setMetric}
          options={[{ value: "revenue", label: "Ciro" }, { value: "profit", label: "Kâr" }, { value: "orders", label: "Sipariş" }]} />
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: H }}>
          {ticks.map((t, i) => (
            <div key={i} className="absolute inset-x-0 border-t border-dashed border-border/70" style={{ top: H - (t / max) * H }}>
              <span className="absolute -top-2 right-0 bg-card pl-1 text-[10px] text-muted-foreground tabular-nums">{metric === "orders" ? Math.round(t) : compact(t)}</span>
            </div>
          ))}
        </div>
        <div className="flex items-end gap-1 pr-9" style={{ height: H }} onMouseLeave={() => setHover(null)}>
          {daily.map((d, i) => {
            const v = vals[i];
            const isToday = i === daily.length - 1;
            return (
              <button key={d.day} type="button" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
                className="group relative flex h-full flex-1 items-end focus-visible:outline-none" style={{ width: `${W}%` }}
                aria-label={`${d.day}: ${fmt(v)}`}>
                <span className="block w-full rounded-t-[4px] transition-[height,opacity] duration-300"
                  style={{ height: `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%`, background: isToday ? "var(--brand)" : color, opacity: h === i ? 1 : 0.55 }} />
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex gap-1 pr-9">
          {daily.map((d, i) => {
            const dt = new Date(d.day + "T12:00:00");
            return <span key={d.day} className={`flex-1 text-center text-[10px] tabular-nums ${i === h ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{i === daily.length - 1 ? "Bugün" : `${dt.getDate()} ${DOW[dt.getDay()]}`}</span>;
          })}
        </div>
      </div>
      {hd && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-md bg-muted/50 px-3 py-2 text-xs">
          <span className="font-medium">{h === daily.length - 1 ? "Bugün" : new Date(hd.day + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })}</span>
          <span>Ciro <b className="tabular-nums">{fmtTRY(hd.revenue)}</b></span>
          <span>Kâr <b className={`tabular-nums ${hd.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{fmtTRY(hd.profit)}</b></span>
          <span>Sipariş <b className="tabular-nums">{hd.orders}</b></span>
        </div>
      )}
    </div>
  );
}
