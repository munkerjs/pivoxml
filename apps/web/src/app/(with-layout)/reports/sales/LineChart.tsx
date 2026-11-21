"use client";
// Basit, tema uyumlu çizgi grafik: genişliğe esner, imleçte değer balonu, sıfır çizgisi (negatif kâr için).
import React from "react";

export interface ChartPoint { day: string; value: number }

export function LineChart({ points, format, bucket = "day", height = "14rem", tone = "primary" }: {
  points: ChartPoint[]; format: (v: number) => string; bucket?: "day" | "week" | "month"; height?: string;
  tone?: "primary" | "emerald" | "sky" | "amber";
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const n = points.length;
  if (n === 0) return <p className="py-10 text-center text-sm text-muted-foreground">Seçili aralıkta veri yok.</p>;
  const vals = points.map((p) => p.value);
  const min = Math.min(0, ...vals);
  const maxRaw = Math.max(0, ...vals);
  const max = maxRaw === min ? min + 1 : maxRaw;
  const PADX = 1.5, PADT = 8, PADB = 14;
  const xPct = (i: number) => (n <= 1 ? 50 : PADX + (i / (n - 1)) * (100 - 2 * PADX));
  const yPct = (v: number) => PADT + ((max - v) / (max - min)) * (100 - PADT - PADB);
  const zero = yPct(0);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${xPct(i).toFixed(2)},${yPct(p.value).toFixed(2)}`).join(" ");
  const area = `${line} L${xPct(n - 1).toFixed(2)},${zero.toFixed(2)} L${xPct(0).toFixed(2)},${zero.toFixed(2)} Z`;
  const color = tone === "emerald" ? "text-emerald-600" : tone === "sky" ? "text-sky-600" : tone === "amber" ? "text-amber-600" : "text-primary";
  const label = (day: string) => {
    const d = new Date(day + "T12:00:00");
    if (bucket === "month") return d.toLocaleDateString("tr-TR", { month: "short", year: "2-digit" });
    return d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit" });
  };
  const longLabel = (day: string) => {
    const d = new Date(day + "T12:00:00");
    if (bucket === "month") return d.toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
    if (bucket === "week") return `${d.toLocaleDateString("tr-TR")} haftası`;
    return d.toLocaleDateString("tr-TR", { weekday: "short", day: "2-digit", month: "long", year: "numeric" });
  };
  const ticks = [...new Set([0, Math.floor((n - 1) / 4), Math.floor((n - 1) / 2), Math.floor(((n - 1) * 3) / 4), n - 1])];
  const onMove = (e: React.MouseEvent) => {
    const el = ref.current; if (!el) return;
    const rect = el.getBoundingClientRect();
    const rel = n <= 1 ? 0 : (((e.clientX - rect.left) / rect.width) * 100 - PADX) / (100 - 2 * PADX);
    setHover(Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1)))));
  };
  return (
    <div ref={ref} className={`relative w-full ${color}`} style={{ height }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <line x1="0" y1={zero} x2="100" y2={zero} className="stroke-border" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <path d={area} fill="currentColor" opacity={0.08} />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover != null && <line x1={xPct(hover)} y1={PADT} x2={xPct(hover)} y2={100 - PADB} stroke="currentColor" strokeOpacity={0.4} strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />}
      </svg>
      {n <= 120 && points.map((p, i) => (
        <div key={p.day} className={`pointer-events-none absolute rounded-full bg-current ${hover === i ? "size-2.5" : "size-1.5"}`}
          style={{ left: `${xPct(i)}%`, top: `${yPct(p.value)}%`, transform: "translate(-50%,-50%)" }} />
      ))}
      {hover != null && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
          style={{ left: `${Math.min(88, Math.max(12, xPct(hover)))}%`, top: `${Math.max(12, yPct(points[hover].value) - 3)}%` }}>
          <div className="font-medium">{longLabel(points[hover].day)}</div>
          <div className={points[hover].value < 0 ? "text-destructive" : ""}>{format(points[hover].value)}</div>
        </div>
      )}
      {ticks.map((i) => (
        <div key={i} className={`absolute bottom-0 text-[10px] text-muted-foreground ${i === 0 ? "" : i === n - 1 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${xPct(i)}%` }}>
          {label(points[i].day)}
        </div>
      ))}
    </div>
  );
}
