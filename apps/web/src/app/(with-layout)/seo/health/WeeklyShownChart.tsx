"use client";
// Haftalık "Google'da görünen ürün" sütun grafiği (tek seri → gösterge yok; başlık seriyi adlandırır). Sütun üstüne gelince değer.
import React from "react";

const nf = new Intl.NumberFormat("tr-TR");
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });

export function WeeklyShownChart({ weekly, base }: { weekly: { end: string; shown: number }[]; base: number }) {
  const [hover, setHover] = React.useState<number | null>(null);
  if (weekly.length < 2) return null;
  const W = 640, H = 160, padL = 40, padB = 22, padT = 8;
  const max = Math.max(1, ...weekly.map((w) => w.shown));
  const step = (W - padL) / weekly.length;
  const bw = Math.max(6, Math.min(28, step - 2));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), max];
  const h = hover != null ? weekly[hover] : null;
  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium">Google aramasında görünen ürün sayısı (haftalık)</div>
        <div className="text-xs text-muted-foreground">
          {h ? <>{fmtDay(h.end)}&apos;e kadar 7 gün: <b className="text-foreground">{nf.format(h.shown)}</b> ürün{base ? ` (%${Math.round((h.shown / base) * 100)})` : ""}</>
            : "Sütunların üzerine gelin. Otopilot çalıştıkça bu sayının artması beklenir (Google'ın yeni içeriği görmesi 1–4 hafta sürer)."}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 h-40 w-full" role="img" aria-label="Haftalık Google'da görünen ürün sayısı">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">{nf.format(t)}</text>
          </g>
        ))}
        {weekly.map((w, i) => {
          const x = padL + i * step + (step - bw) / 2;
          const top = y(w.shown), bottom = y(0), hgt = Math.max(0, bottom - top);
          const r = Math.min(4, hgt, bw / 2);
          // Yalnız üst köşeler yuvarlak; taban çizgiye oturur.
          const d = `M${x},${bottom} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${bottom} Z`;
          return (
            <g key={w.end} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * step} y={padT} width={step} height={H - padT - padB} fill="transparent" />
              <path d={d} className={hover === i ? "fill-primary" : "fill-primary/70"} />
              {(i === 0 || i === weekly.length - 1 || i % 3 === 0) && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">{fmtDay(w.end)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <details className="mt-1 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Tablo olarak göster</summary>
        <table className="mt-1"><tbody>{weekly.map((w) => <tr key={w.end}><td className="pr-4">{fmtDay(w.end)}</td><td className="tabular-nums">{nf.format(w.shown)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}
