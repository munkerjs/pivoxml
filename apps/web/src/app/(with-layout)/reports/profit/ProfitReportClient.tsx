"use client";
// Kârlılık raporu: net kâr (komisyon+kargo düşülmüş) — özet + kanal/kaynak/ürün kırılımı + günlük trend.
import React from "react";
import { Loader2, TrendingUp, Package, Store } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { profitReportAction, type ProfitReport } from "./actions";
import { ProductProfitGrid } from "./ProductProfitGrid";

const SRC: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const fmt = (v: number) => `₺${(v || 0).toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function presetRange(p: "30" | "month" | "90"): { from: string; to: string } {
  const today = new Date(), from = new Date();
  if (p === "30") from.setDate(from.getDate() - 29); else if (p === "90") from.setDate(from.getDate() - 89); else from.setDate(1);
  return { from: isoDay(from), to: isoDay(today) };
}
const marginPct = (profit: number, revenue: number) => (revenue > 0 ? (profit / revenue) * 100 : 0);

export default function ProfitReportClient() {
  const [range, setRange] = React.useState(() => presetRange("30"));
  const [preset, setPreset] = React.useState<"30" | "month" | "90" | "custom">("30");
  const [data, setData] = React.useState<ProfitReport | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => { profitReportAction(range).then(setData).finally(() => setLoading(false)); }, 200);
    return () => clearTimeout(t);
  }, [range]);

  const applyPreset = (p: "30" | "month" | "90") => { setRange(presetRange(p)); setPreset(p); };
  const setDate = (k: "from" | "to", v: string) => { setRange((r) => ({ ...r, [k]: v })); setPreset("custom"); };

  const s = data?.summary;

  return (
    <div className="space-y-4">
      {/* Tarih aralığı */}
      <div className="flex flex-wrap items-center gap-2">
        {([["30", "Son 30 Gün"], ["month", "Bu Ay"], ["90", "Son 90 Gün"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => applyPreset(k)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${preset === k ? "bg-primary text-primary-foreground" : "border text-muted-foreground hover:bg-muted"}`}>{l}</button>
        ))}
        <div className="ml-auto flex items-center gap-1.5">
          <Input type="date" value={range.from} onChange={(e) => setDate("from", e.target.value)} className="h-9 w-auto px-2 text-xs" />
          <span className="text-muted-foreground">–</span>
          <Input type="date" value={range.to} onChange={(e) => setDate("to", e.target.value)} className="h-9 w-auto px-2 text-xs" />
        </div>
      </div>

      {/* Özet kartlar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Net Kâr" value={s ? fmt(s.profit) : "—"} sub={s ? `%${marginPct(s.profit, s.revenue).toFixed(1)} marj` : ""} tone={s && s.profit < 0 ? "bad" : "good"} />
        <Kpi label="Ciro" value={s ? fmt(s.revenue) : "—"} />
        <Kpi label="Maliyet" value={s ? fmt(s.cost) : "—"} />
        <Kpi label="Sipariş" value={s ? s.count.toLocaleString("tr-TR") : "—"} />
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          {/* Günlük net kâr trendi */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><TrendingUp className="size-4 text-primary" /> Günlük Net Kâr</CardTitle></CardHeader>
            <CardContent>
              {!data?.daily.length ? <p className="py-6 text-center text-sm text-muted-foreground">Seçili aralıkta veri yok.</p> : (
                <ProfitLineChart points={data.daily.map((d) => ({ day: d.day, profit: d.profit }))} />
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <GroupTable title="Kaynağa Göre" icon={<Store className="size-4 text-primary" />} rows={data?.bySource ?? []} labelFn={(r) => SRC[r.key] ?? r.label} />
            <GroupTable title="Kanala Göre" icon={<Store className="size-4 text-primary" />} rows={data?.byChannel ?? []} labelFn={(r) => r.label} />
          </div>

          {/* Ürün-kâr gridi (kanal filtresi + progress bar'lı) */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Package className="size-4 text-primary" /> Ürün Kârlılığı</CardTitle></CardHeader>
            <CardContent>
              <ProductProfitGrid range={range} />
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">Net kâr = KDV-hariç satış − maliyet − pazaryeri komisyonu − tahmini kargo. İptal/iade siparişler hariç. Yalnız kartı/havuzu eşleşen (kârı hesaplanan) satırlar dahildir. Bar'lar seçili tarih/kanal filtresindeki en yüksek değere göre orantılıdır.</p>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-600" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function GroupTable({ title, icon, rows, labelFn }: { title: string; icon: React.ReactNode; rows: import("./actions").ProfitReport["byChannel"]; labelFn: (r: import("./actions").ProfitReport["byChannel"][number]) => string }) {
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base">{icon} {title}</CardTitle></CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-1.5 font-medium">Ad</th><th className="px-3 py-1.5 text-right font-medium">Sipariş</th><th className="px-3 py-1.5 text-right font-medium">Ciro</th><th className="px-3 py-1.5 text-right font-medium">Komisyon</th><th className="px-3 py-1.5 text-right font-medium">Net Kâr</th></tr>
            </thead>
            <tbody>
              {!rows.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">Veri yok.</td></tr>}
              {rows.map((r) => (
                <tr key={r.key} className="border-t">
                  <td className="px-3 py-1.5">{labelFn(r)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{r.count}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmt(r.revenue)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{r.commission ? fmt(r.commission) : "—"}</td>
                  <td className={`px-3 py-1.5 text-right font-medium tabular-nums ${r.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{fmt(r.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

/** Günlük net kâr line chart'ı (SVG). Negatifleri sıfır çizgisiyle gösterir; tema-duyarlı. */
function ProfitLineChart({ points }: { points: { day: string; profit: number }[] }) {
  const W = 760, H = 190, padL = 6, padR = 6, padT = 14, padB = 20;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const n = points.length;
  const vals = points.map((p) => p.profit);
  const min = Math.min(0, ...vals);
  const maxRaw = Math.max(0, ...vals);
  const max = maxRaw === min ? min + 1 : maxRaw;
  const x = (i: number) => padL + (n <= 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (v: number) => padT + ((max - v) / (max - min)) * innerH;
  const zeroY = y(0);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.profit).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${zeroY.toFixed(1)} L${x(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
  const fmtDay = (sIso: string) => new Date(sIso).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit" });
  const tickIdx = [...new Set([0, Math.floor((n - 1) / 2), n - 1])].filter((i) => i >= 0);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-primary" style={{ maxHeight: "13rem" }} role="img" aria-label="Günlük net kâr">
      {/* Sıfır çizgisi */}
      <line x1={padL} y1={zeroY} x2={W - padR} y2={zeroY} className="stroke-border" strokeWidth={1} strokeDasharray="3 3" />
      {/* Alan dolgusu */}
      <path d={area} fill="currentColor" opacity={0.08} />
      {/* Çizgi */}
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {/* Noktalar + hover ipucu */}
      {points.map((p, i) => (
        <g key={p.day}>
          <circle cx={x(i)} cy={y(p.profit)} r={2} fill="currentColor" />
          <circle cx={x(i)} cy={y(p.profit)} r={7} fill="transparent">
            <title>{`${new Date(p.day).toLocaleDateString("tr-TR")} · ${fmt(p.profit)}`}</title>
          </circle>
        </g>
      ))}
      {/* X ekseni tarih etiketleri */}
      {tickIdx.map((i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-muted-foreground" fontSize={10}>
          {fmtDay(points[i].day)}
        </text>
      ))}
    </svg>
  );
}
