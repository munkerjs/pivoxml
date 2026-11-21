"use client";
// Ürün satış detayı (WooCommerce Raporlar benzeri): dönem içi sipariş / adet / ciro grafiği + site kırılımı + son siparişler.
import React from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Radar } from "lucide-react";
import type { SalesProductRow } from "@velocity/db";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/button";
import { bucketSeries, marginPct } from "@/lib/reports/salesRange";
import { LineChart } from "./LineChart";
import { getProductDetailAction } from "./actions";

const money = (v: number) => `₺${(v || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
const nf = (v: number) => (v || 0).toLocaleString("tr-TR");
const STATUS: Record<string, string> = { pending: "Bekliyor", processing: "Hazırlanıyor", shipped: "Kargoda", delivered: "Tamamlandı", cancelled: "İptal", returned: "İade", refunded: "İade" };
type Metric = "orders" | "units" | "revenue" | "profit";

export function ProductDetailModal({ row, query, onClose, onTrack }: {
  row: SalesProductRow; query: { from: string; to: string; channelId: string };
  onClose: () => void; onTrack: (mscId: string, name: string) => void;
}) {
  const [data, setData] = React.useState<Awaited<ReturnType<typeof getProductDetailAction>>>(null);
  const [loading, setLoading] = React.useState(true);
  const [failed, setFailed] = React.useState(false);
  const [metric, setMetric] = React.useState<Metric>("units");

  React.useEffect(() => {
    let alive = true;
    setLoading(true); setFailed(false);
    getProductDetailAction(row.key, query)
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [row.key, query]);

  const series = React.useMemo(() => bucketSeries((data?.daily ?? []).map((d) => ({ day: d.day, value: d[metric] })), (a, b) => ({ day: a.day, value: a.value + b.value })), [data, metric]);
  const m = marginPct(row.profit, row.profitRevenue);

  return (
    <Modal open onClose={onClose} title={row.name} className="max-w-4xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{row.sku ? `SKU: ${row.sku} · ` : ""}{query.from} — {query.to}</span>
          <div className="flex gap-2">
            {row.mscId && <Button size="sm" variant="outline" onClick={() => onTrack(row.mscId!, row.name)}><Radar className="size-4" /> Fiyat takibine ekle</Button>}
            {row.mscId && <Button asChild size="sm" variant="outline"><Link href={`/msc/${row.mscId}`} target="_blank"><ExternalLink className="size-4" /> Ürün kartı</Link></Button>}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          <Stat label="Satılan adet" value={nf(row.units)} />
          <Stat label="Sipariş" value={nf(row.orders)} />
          <Stat label="Ciro" value={money(row.revenue)} />
          <Stat label="Net kâr" value={row.profit == null ? "—" : money(row.profit)} sub={m == null ? undefined : `%${m.toLocaleString("tr-TR")} marj`} />
          <Stat label="İptal/iade adet" value={nf(row.cancelledUnits)} />
        </div>
        <div className="rounded-md border p-3">
          <div className="mb-2 flex flex-wrap gap-1">
            {([["units", "Adet"], ["orders", "Sipariş"], ["revenue", "Ciro"], ["profit", "Net Kâr"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setMetric(k)} className={`rounded px-2.5 py-1 text-xs font-medium ${metric === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
            ))}
          </div>
          {loading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
            : failed ? <p className="py-8 text-center text-sm text-destructive">Grafik yüklenemedi. Tekrar deneyin.</p>
            : <LineChart points={series.points} bucket={series.bucket} height="12rem" tone={metric === "units" ? "sky" : metric === "profit" ? "emerald" : "primary"}
                format={metric === "units" ? (v) => `${nf(v)} adet` : metric === "orders" ? (v) => `${nf(v)} sipariş` : money} />}
        </div>
        {data && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="overflow-x-auto rounded-md border">
              <div className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">Sitelere göre</div>
              <table className="w-full text-sm">
                <tbody>
                  {!data.byChannel.length && <tr><td className="px-3 py-6 text-center text-muted-foreground">Veri yok.</td></tr>}
                  {data.byChannel.map((c) => (
                    <tr key={c.label} className="border-t"><td className="px-3 py-1.5">{c.label}</td><td className="px-3 py-1.5 text-right tabular-nums">{nf(c.units)} adet</td><td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{nf(c.orders)} sip.</td><td className="px-3 py-1.5 text-right tabular-nums">{money(c.revenue)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="max-h-72 overflow-auto rounded-md border">
              <div className="sticky top-0 border-b bg-muted px-3 py-2 text-sm font-medium">Son siparişler</div>
              <table className="w-full text-sm">
                <tbody>
                  {!data.recent.length && <tr><td className="px-3 py-6 text-center text-muted-foreground">Sipariş yok.</td></tr>}
                  {data.recent.map((o, i) => (
                    <tr key={`${o.orderId}-${i}`} className="border-t">
                      <td className="px-3 py-1.5"><Link href={`/channels/orders?order=${o.orderId}`} className="text-primary hover:underline" target="_blank">#{o.number}</Link><div className="text-xs text-muted-foreground">{o.date ? new Date(o.date).toLocaleDateString("tr-TR") : "—"} · {o.channel ?? "—"}</div></td>
                      <td className="px-3 py-1.5 text-xs">{STATUS[o.status] ?? o.status}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{nf(o.quantity)} × {money(o.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
