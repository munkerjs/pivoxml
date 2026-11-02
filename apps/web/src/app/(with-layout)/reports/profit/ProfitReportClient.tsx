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
        <Kpi label="Net Kâr" value={s ? fmt(s.profit) : "—"} sub={s ? `%${marginPct(s.profit, s.profitRevenue || s.revenue).toFixed(1)} marj` : ""} tone={s && s.profit < 0 ? "bad" : "good"} />
        <Kpi label="Ciro" value={s ? fmt(s.revenue) : "—"} />
        <Kpi label="Maliyet" value={s ? fmt(s.cost) : "—"} />
        <Kpi label="Sipariş" value={s ? s.count.toLocaleString("tr-TR") : "—"} />
      </div>
      {s && s.noProfitCount > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <strong>{s.noProfitCount.toLocaleString("tr-TR")}</strong> siparişin kârı hesaplanamadı: en az bir kalemi bir ürün kartına bağlı değil (silinmiş / eşleşmeyen ürün).
          Bu siparişler ciroda var, Net Kâr&apos;da yok; marj yalnız kârı bilinen siparişlerle hesaplanır.
        </p>
      )}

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

/** Günlük net kâr line chart'ı. SVG çizgi genişliğe esner (non-scaling-stroke), noktalar HTML
 *  (daire kalır), imleç takipli tooltip değer gösterir. Negatifleri sıfır çizgisiyle gösterir. */
function ProfitLineChart({ points }: { points: { day: string; profit: number }[] }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const n = points.length;
  const vals = points.map((p) => p.profit);
  const min = Math.min(0, ...vals);
  const maxRaw = Math.max(0, ...vals);
  const max = maxRaw === min ? min + 1 : maxRaw;
  // Yüzde-tabanlı koordinatlar (viewBox 0-100, preserveAspectRatio=none ile tam genişliğe esner).
  const PADX = 1.5, PADT = 8, PADB = 16;
  const xPct = (i: number) => (n <= 1 ? 50 : PADX + (i / (n - 1)) * (100 - 2 * PADX));
  const yPct = (v: number) => PADT + ((max - v) / (max - min)) * (100 - PADT - PADB);
  const zeroYP = yPct(0);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${xPct(i).toFixed(2)},${yPct(p.profit).toFixed(2)}`).join(" ");
  const area = `${line} L${xPct(n - 1).toFixed(2)},${zeroYP.toFixed(2)} L${xPct(0).toFixed(2)},${zeroYP.toFixed(2)} Z`;
  const fmtDay = (sIso: string) => new Date(sIso).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit" });
  const tickIdx = [...new Set([0, Math.floor((n - 1) / 2), n - 1])].filter((i) => i >= 0);

  const onMove = (e: React.MouseEvent) => {
    const el = ref.current; if (!el || n === 0) return;
    const rect = el.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const rel = n <= 1 ? 0 : (fx * 100 - PADX) / (100 - 2 * PADX);
    setHover(Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1)))));
  };

  return (
    <div ref={ref} className="relative w-full" style={{ height: "13rem" }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible text-primary" aria-label="Günlük net kâr">
        <line x1="0" y1={zeroYP} x2="100" y2={zeroYP} className="stroke-border" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <path d={area} fill="currentColor" opacity={0.08} />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover != null && (
          <line x1={xPct(hover)} y1={PADT} x2={xPct(hover)} y2={100 - PADB} className="stroke-primary" strokeOpacity={0.4} strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        )}
      </svg>

      {/* Noktalar (HTML → daire kalır, esnemeden etkilenmez) */}
      {points.map((p, i) => (
        <div key={p.day}
          className={`pointer-events-none absolute rounded-full bg-primary transition-all ${hover === i ? "size-2.5 ring-4 ring-primary/20" : "size-1.5"}`}
          style={{ left: `${xPct(i)}%`, top: `${yPct(p.profit)}%`, transform: "translate(-50%,-50%)" }}
        />
      ))}

      {/* Tooltip */}
      {hover != null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs shadow-md"
          style={{ left: `${Math.min(88, Math.max(12, xPct(hover)))}%`, top: `${Math.max(10, yPct(points[hover].profit) - 3)}%` }}
        >
          <div className="font-medium">{new Date(points[hover].day).toLocaleDateString("tr-TR")}</div>
          <div className={points[hover].profit < 0 ? "text-destructive" : "text-primary"}>{fmt(points[hover].profit)}</div>
        </div>
      )}

      {/* X ekseni tarih etiketleri */}
      {tickIdx.map((i) => (
        <div key={i} className={`absolute bottom-0 text-[10px] text-muted-foreground ${i === 0 ? "" : i === n - 1 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${xPct(i)}%` }}>
          {fmtDay(points[i].day)}
        </div>
      ))}
    </div>
  );
}
