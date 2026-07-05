"use client";
import React, { useMemo, useState } from "react";
import type { AiDailyPoint, FeedActivityPoint } from "@velocity/db";

const CHART = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const fmtUsd = (n: number) => "$" + n.toFixed(n < 1 ? 4 : 2);
const fmtDayLabel = (iso: string) => { const d = new Date(iso + "T00:00:00"); return d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit" }); };

/** Son N günü sürekli eksende doldurur (kullanım olmayan günler = 0). */
function fillDays(points: AiDailyPoint[], days: number): AiDailyPoint[] {
  const map = new Map(points.map((p) => [p.day, p]));
  const out: AiDailyPoint[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    out.push(map.get(key) ?? { day: key, costUsd: 0, inputTokens: 0, outputTokens: 0, count: 0 });
  }
  return out;
}

/** Günlük AI maliyeti — bar chart (hover tooltip). */
export function AiCostChart({ points, days = 30 }: { points: AiDailyPoint[]; days?: number }) {
  const data = useMemo(() => fillDays(points, days), [points, days]);
  const [hi, setHi] = useState<number | null>(null);
  const w = 720, h = 200, padL = 44, padB = 22, padT = 12;
  const maxV = Math.max(...data.map((d) => d.costUsd), 0.0001);
  const innerW = w - padL - 8, innerH = h - padB - padT;
  const bw = innerW / data.length;
  const total = data.reduce((s, d) => s + d.costUsd, 0);
  const calls = data.reduce((s, d) => s + d.count, 0);

  if (calls === 0) return <Empty label="Bu dönemde AI kullanımı yok." />;

  return (
    <div>
      <div className="mb-2 flex items-baseline gap-4">
        <div><span className="text-2xl font-bold">{fmtUsd(total)}</span><span className="ml-1 text-xs text-muted-foreground">son {days} gün</span></div>
        <div className="text-xs text-muted-foreground">{calls.toLocaleString("tr-TR")} işlem</div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
        <line x1={padL} y1={padT} x2={padL} y2={h - padB} className="stroke-border" />
        <line x1={padL} y1={h - padB} x2={w - 8} y2={h - padB} className="stroke-border" />
        <text x={padL - 6} y={padT + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">{fmtUsd(maxV)}</text>
        <text x={padL - 6} y={h - padB} textAnchor="end" className="fill-muted-foreground text-[10px]">$0</text>
        {data.map((d, i) => {
          const bh = (d.costUsd / maxV) * innerH;
          const x = padL + i * bw;
          const y = h - padB - bh;
          return (
            <g key={d.day}>
              {bh > 0 && <rect x={x + bw * 0.15} y={y} width={bw * 0.7} height={bh} rx={1.5} style={{ fill: "var(--primary)" }} opacity={hi === null || hi === i ? 1 : 0.4} />}
              <rect x={x} y={padT} width={bw} height={innerH} fill="transparent" style={{ cursor: "pointer" }}
                onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi((c) => (c === i ? null : c))} />
            </g>
          );
        })}
        {data.length > 0 && [0, Math.floor(data.length / 2), data.length - 1].map((i) => (
          <text key={i} x={padL + i * bw + bw / 2} y={h - padB + 14} textAnchor="middle" className="fill-muted-foreground text-[10px]">{fmtDayLabel(data[i].day)}</text>
        ))}
        {hi != null && (() => {
          const d = data[hi]; const x = padL + hi * bw + bw / 2;
          const bwd = 140, bhd = 46; const bx = Math.min(Math.max(x - bwd / 2, 2), w - bwd - 2);
          return (
            <g pointerEvents="none">
              <rect x={bx} y={padT} width={bwd} height={bhd} rx={6} className="fill-popover stroke-border" />
              <text x={bx + 8} y={padT + 16} className="fill-foreground text-[12px] font-semibold">{fmtUsd(d.costUsd)}</text>
              <text x={bx + 8} y={padT + 30} className="fill-muted-foreground text-[10px]">{d.count} işlem · {(d.inputTokens + d.outputTokens).toLocaleString("tr-TR")} token</text>
              <text x={bx + 8} y={padT + 42} className="fill-muted-foreground text-[10px]">{new Date(d.day + "T00:00:00").toLocaleDateString("tr-TR")}</text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}

type FeedMetric = keyof Omit<FeedActivityPoint, "day">;
const FEED_METRICS: { key: FeedMetric; label: string; color: string }[] = [
  { key: "updated", label: "Güncellenen", color: "var(--chart-2)" },
  { key: "inserted", label: "Eklenen", color: "var(--chart-1)" },
  { key: "processed", label: "İşlenen", color: "var(--chart-3)" },
  { key: "skipped", label: "Atlanan", color: "var(--chart-4)" },
  { key: "errors", label: "Hatalı", color: "var(--chart-5)" },
];

/** Feed senkron aktivitesi — metrik seçilebilen günlük bar grafiği. */
export function FeedActivityChart({ points, days = 30 }: { points: FeedActivityPoint[]; days?: number }) {
  const [metric, setMetric] = useState<FeedMetric>("updated");
  const active = FEED_METRICS.find((m) => m.key === metric)!;
  const [hi, setHi] = useState<number | null>(null);

  const data = useMemo(() => {
    const map = new Map(points.map((p) => [p.day, p]));
    const out: FeedActivityPoint[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const key = new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10);
      out.push(map.get(key) ?? { day: key, inserted: 0, updated: 0, skipped: 0, processed: 0, errors: 0 });
    }
    return out;
  }, [points, days]);

  const total = data.reduce((s, d) => s + d[metric], 0);
  const w = 720, h = 200, padL = 44, padB = 22, padT = 12;
  const maxV = Math.max(...data.map((d) => d[metric]), 1);
  const innerW = w - padL - 8, innerH = h - padB - padT;
  const bw = innerW / data.length;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {FEED_METRICS.map((m) => (
          <button key={m.key} onClick={() => setMetric(m.key)}
            className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${metric === m.key ? "text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}
            style={metric === m.key ? { background: m.color } : undefined}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="mb-1"><span className="text-2xl font-bold">{total.toLocaleString("tr-TR")}</span><span className="ml-1.5 text-xs text-muted-foreground">{active.label.toLowerCase()} · son {days} gün</span></div>
      {total === 0 ? <Empty label="Bu dönemde kayıt yok." /> : (
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
          <line x1={padL} y1={padT} x2={padL} y2={h - padB} className="stroke-border" />
          <line x1={padL} y1={h - padB} x2={w - 8} y2={h - padB} className="stroke-border" />
          <text x={padL - 6} y={padT + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">{maxV.toLocaleString("tr-TR")}</text>
          <text x={padL - 6} y={h - padB} textAnchor="end" className="fill-muted-foreground text-[10px]">0</text>
          {data.map((d, i) => {
            const v = d[metric];
            const bh = (v / maxV) * innerH;
            const x = padL + i * bw;
            return (
              <g key={d.day}>
                {bh > 0 && <rect x={x + bw * 0.15} y={h - padB - bh} width={bw * 0.7} height={bh} rx={1.5} style={{ fill: active.color }} opacity={hi === null || hi === i ? 1 : 0.4} />}
                <rect x={x} y={padT} width={bw} height={innerH} fill="transparent" style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi((c) => (c === i ? null : c))} />
              </g>
            );
          })}
          {[0, Math.floor(data.length / 2), data.length - 1].map((i) => (
            <text key={i} x={padL + i * bw + bw / 2} y={h - padB + 14} textAnchor="middle" className="fill-muted-foreground text-[10px]">{fmtDayLabel(data[i].day)}</text>
          ))}
          {hi != null && (() => {
            const d = data[hi]; const x = padL + hi * bw + bw / 2;
            const bwd = 150, bhd = 34; const bx = Math.min(Math.max(x - bwd / 2, 2), w - bwd - 2);
            return (
              <g pointerEvents="none">
                <rect x={bx} y={padT} width={bwd} height={bhd} rx={6} className="fill-popover stroke-border" />
                <text x={bx + 8} y={padT + 15} className="fill-foreground text-[12px] font-semibold">{d[metric].toLocaleString("tr-TR")} {active.label.toLowerCase()}</text>
                <text x={bx + 8} y={padT + 28} className="fill-muted-foreground text-[10px]">{new Date(d.day + "T00:00:00").toLocaleDateString("tr-TR")}</text>
              </g>
            );
          })()}
        </svg>
      )}
    </div>
  );
}

/** Ürün hattı dağılımı — donut. */
export function PipelineDonut({ segments }: { segments: { label: string; value: number; color: string }[] }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const r = 52, cx = 70, cy = 70, sw = 20, C = 2 * Math.PI * r;
  let acc = 0;
  if (total === 0) return <Empty label="Henüz ürün yok." />;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0 -rotate-90">
        <circle cx={cx} cy={cy} r={r} fill="none" strokeWidth={sw} className="stroke-muted" />
        {segments.map((s) => {
          if (s.value === 0) return null;
          const len = (s.value / total) * C;
          const el = <circle key={s.label} cx={cx} cy={cy} r={r} fill="none" strokeWidth={sw} style={{ stroke: s.color }} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} />;
          acc += len;
          return el;
        })}
      </svg>
      <div className="space-y-1.5">
        {segments.map((s) => (
          <div key={s.label} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} />
            <span className="text-muted-foreground">{s.label}</span>
            <span className="ml-auto font-semibold tabular-nums">{s.value.toLocaleString("tr-TR")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Model bazında AI maliyeti — yatay barlar. */
export function ByModelBars({ rows }: { rows: { modelId: string; total: string; count: number }[] }) {
  const data = rows.filter((r) => Number(r.total) > 0 || r.count > 0).slice(0, 6);
  if (data.length === 0) return <Empty label="Model bazında kayıt yok." />;
  const max = Math.max(...data.map((r) => Number(r.total)), 0.0001);
  return (
    <div className="space-y-2.5">
      {data.map((r, i) => (
        <div key={r.modelId} className="text-xs">
          <div className="mb-1 flex justify-between"><span className="truncate pr-2 font-medium text-foreground">{r.modelId}</span><span className="shrink-0 tabular-nums text-muted-foreground">{fmtUsd(Number(r.total))} · {r.count} işlem</span></div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full" style={{ width: `${Math.max((Number(r.total) / max) * 100, 2)}%`, background: CHART[i % CHART.length] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Empty({ label }: { label: string }) {
  return <div className="flex h-32 items-center justify-center text-center text-sm text-muted-foreground">{label}</div>;
}
