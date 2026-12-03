"use client";
// Tek serili haftalık sütun grafiği (gösterge yok; başlık seriyi adlandırır). Üzerine gelince haftanın değeri.
import React from "react";

const nf = new Intl.NumberFormat("tr-TR");
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });

export function WeeklyBars({ title, data, unit }: { title: string; data: { end: string; v: number }[]; unit: string }) {
  const [hover, setHover] = React.useState<number | null>(null);
  if (data.length < 2) return null;
  const W = 420, H = 140, padL = 36, padB = 20, padT = 8;
  const max = Math.max(1, ...data.map((w) => w.v));
  const step = (W - padL) / data.length;
  const bw = Math.max(6, Math.min(24, step - 2));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const h = hover != null ? data[hover] : null;
  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{h ? <>{fmtDay(h.end)}&apos;e kadar 7 gün: <b className="text-foreground">{nf.format(h.v)}</b> {unit}</> : "Haftalık"}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 h-36 w-full" role="img" aria-label={title}>
        {[0, Math.round(max / 2), max].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">{nf.format(t)}</text>
          </g>
        ))}
        {data.map((w, i) => {
          const x = padL + i * step + (step - bw) / 2;
          return (
            <g key={w.end} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * step} y={padT} width={step} height={H - padT - padB} fill="transparent" />
              <rect x={x} y={y(w.v)} width={bw} height={Math.max(0, H - padB - y(w.v))} rx={3}
                className={hover === i ? "fill-primary" : "fill-primary/70"} />
            </g>
          );
        })}
        {data.map((w, i) => (i % 3 === data.length % 3 || i === data.length - 1) && (
          <text key={`l${w.end}`} x={padL + i * step + step / 2} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">{fmtDay(w.end)}</text>
        ))}
      </svg>
    </div>
  );
}
