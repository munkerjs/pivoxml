"use client";
import React from "react";

/** Günlük tıklama — tek seri sütun grafiği (başlık seriyi adlandırır, gösterge yok). Üzerine gelince gün + değer. */
export function ClicksChart({ data }: { data: { day: string; clicks: number }[] }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.clicks));
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  const label = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
  const every = Math.ceil(data.length / 8);
  const h = hover != null ? data[hover] : null;

  return (
    <div className="relative">
      <div className="flex gap-2">
        <div className="flex h-48 flex-col justify-between py-0.5 text-right text-[11px] tabular-nums text-muted-foreground">
          {[...ticks].reverse().map((t) => <span key={t}>{t.toLocaleString("tr-TR")}</span>)}
        </div>
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            {ticks.map((t) => <div key={t} className="border-t border-dashed border-border/70" />)}
          </div>
          <div className="relative flex h-48 items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => (
              <div key={d.day} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                aria-label={`${label(d.day)}: ${d.clicks} tıklama`}>
                <div className={`w-full rounded-t-[4px] ${hover === i ? "bg-primary" : "bg-primary/75"}`} style={{ height: `${(d.clicks / max) * 100}%`, minHeight: d.clicks ? 2 : 0 }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-[2px] text-[10px] text-muted-foreground">
            {data.map((d, i) => <span key={d.day} className="flex-1 truncate text-center">{i % every === 0 ? label(d.day) : ""}</span>)}
          </div>
          {h && (
            <div className="pointer-events-none absolute -top-2 rounded-md border bg-popover px-2 py-1 text-xs shadow"
              style={{ left: `${((hover! + 0.5) / data.length) * 100}%`, transform: "translate(-50%, -100%)" }}>
              <div className="text-muted-foreground">{label(h.day)}</div>
              <div className="font-semibold tabular-nums">{h.clicks.toLocaleString("tr-TR")} tıklama</div>
            </div>
          )}
        </div>
      </div>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Tablo olarak göster</summary>
        <table className="mt-2 w-full max-w-sm tabular-nums">
          <tbody>{data.map((d) => <tr key={d.day} className="border-b last:border-0"><td className="py-1">{label(d.day)}</td><td className="py-1 text-right">{d.clicks}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
