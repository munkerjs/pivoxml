"use client";
// Kârlılık raporu: net kâr (komisyon+kargo düşülmüş) — özet + kanal/kaynak/ürün kırılımı + günlük trend.
import React from "react";
import { Loader2, TrendingUp, Package, Store, ExternalLink, ImageOff } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { profitReportAction, type ProfitReport } from "./actions";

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
  const dayMax = Math.max(1, ...(data?.daily ?? []).map((d) => d.profit));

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
                <div className="flex h-40 items-end gap-0.5">
                  {data.daily.map((d) => (
                    <div key={d.day} className="group relative flex-1" title={`${new Date(d.day).toLocaleDateString("tr-TR")} · ${fmt(d.profit)}`}>
                      <div className="mx-auto w-full rounded-t bg-primary/70 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(2, (d.profit / dayMax) * 100)}%` }} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <GroupTable title="Kaynağa Göre" icon={<Store className="size-4 text-primary" />} rows={data?.bySource ?? []} labelFn={(r) => SRC[r.key] ?? r.label} />
            <GroupTable title="Kanala Göre" icon={<Store className="size-4 text-primary" />} rows={data?.byChannel ?? []} labelFn={(r) => r.label} />
          </div>

          {/* En kârlı ürünler */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Package className="size-4 text-primary" /> En Kârlı Ürünler</CardTitle></CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr><th className="px-3 py-1.5 font-medium">Ürün</th><th className="px-3 py-1.5 text-right font-medium">Adet</th><th className="px-3 py-1.5 text-right font-medium">Sipariş</th><th className="px-3 py-1.5 text-right font-medium">Ciro</th><th className="px-3 py-1.5 text-right font-medium">Net Kâr</th></tr>
                  </thead>
                  <tbody>
                    {!data?.topProducts.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">Kârı hesaplanmış ürün yok.</td></tr>}
                    {data?.topProducts.map((p, i) => (
                      <tr key={i} className="border-t">
                        <td className="px-3 py-1.5">
                          <div className="flex items-center gap-2.5">
                            {p.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.image} alt="" className="size-9 shrink-0 rounded border object-cover" loading="lazy" />
                            ) : (
                              <div className="flex size-9 shrink-0 items-center justify-center rounded border bg-muted text-muted-foreground"><ImageOff className="size-4" /></div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="line-clamp-1 font-medium">{p.name}</span>
                                {p.mscId && (
                                  <a href={`/msc/${p.mscId}`} target="_blank" rel="noopener noreferrer" title="Ürünü yeni sekmede aç"
                                     className="shrink-0 text-muted-foreground hover:text-primary">
                                    <ExternalLink className="size-3.5" />
                                  </a>
                                )}
                              </div>
                              {p.sku && <div className="text-xs text-muted-foreground">SKU: {p.sku}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{p.qty}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{p.orders}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(p.revenue)}</td>
                        <td className="px-3 py-1.5 text-right font-medium tabular-nums text-emerald-600">{fmt(p.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">Net kâr = KDV-hariç satış − maliyet − pazaryeri komisyonu − tahmini kargo. İptal/iade siparişler hariç. Yalnız kartı/havuzu eşleşen (kârı hesaplanan) satırlar dahildir.</p>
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
