"use client";
// Ürün detayı > Siparişler: bu ürünün geçtiği siparişler; üstte ciro / kâr / adet / sipariş kartları, tarih ön ayarları.
// Satıra tıklayınca sipariş detayı (sipariş havuzunda açılır).
import * as React from "react";
import Link from "next/link";
import { Receipt, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import type { MscOrderLine, MscOrderSummary } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getMscOrders } from "./ordersActions";

const tl = (n: number) => "₺" + n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Preset = "7" | "30" | "90" | "365" | "all";
const PRESETS: [Preset, string][] = [["7", "7 gün"], ["30", "30 gün"], ["90", "90 gün"], ["365", "1 yıl"], ["all", "Tümü"]];
const rangeOf = (p: Preset) => { if (p === "all") return { from: "", to: "" }; const f = new Date(); f.setDate(f.getDate() - (Number(p) - 1)); return { from: iso(f), to: iso(new Date()) }; };
const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Bekliyor", tone: "warning" }, processing: { label: "Hazırlanıyor", tone: "notice" }, shipped: { label: "Kargoda", tone: "progress" },
  delivered: { label: "Tamamlandı", tone: "success" }, cancelled: { label: "İptal", tone: "critical" }, returned: { label: "İade", tone: "critical" }, refunded: { label: "İade/Ret", tone: "critical" },
};
const toneStyle = (t: string): React.CSSProperties => ({ background: `var(--sev-${t === "progress" ? "notice" : t}-soft, var(--muted))`, color: `var(--sev-${t === "progress" ? "notice" : t}-fg, var(--muted-foreground))` });

export function OrdersTab({ mscId }: { mscId: string }) {
  const [preset, setPreset] = React.useState<Preset | "custom">("90");
  const [range, setRange] = React.useState(rangeOf("90"));
  const [data, setData] = React.useState<{ lines: MscOrderLine[]; summary: MscOrderSummary } | null>(null);
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    getMscOrders(mscId, range.from || undefined, range.to || undefined).then((d) => { if (alive) { setData(d); setLoading(false); } });
    return () => { alive = false; };
  }, [mscId, range.from, range.to]);
  const s = data?.summary;
  const margin = s && s.revenue > 0 ? (s.profit / s.revenue) * 100 : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border bg-card p-0.5">
          {PRESETS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setPreset(k); setRange(rangeOf(k)); }}
              className={cn("rounded-md px-2.5 py-1 text-xs whitespace-nowrap", preset === k ? "bg-muted font-semibold" : "text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
        <Input type="date" value={range.from} onChange={(e) => { setPreset("custom"); setRange((r) => ({ ...r, from: e.target.value })); }} className="h-8 w-[8.5rem] px-2 text-xs" aria-label="Başlangıç" />
        <span className="text-muted-foreground">–</span>
        <Input type="date" value={range.to} onChange={(e) => { setPreset("custom"); setRange((r) => ({ ...r, to: e.target.value })); }} className="h-8 w-[8.5rem] px-2 text-xs" aria-label="Bitiş" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={<Wallet className="size-5" />} tone="blue" label="Ciro" value={s ? tl(s.revenue) : "—"} sub="Hazırlanan, kargodaki ve tamamlanan siparişler" loading={loading} />
        <Kpi icon={<TrendingUp className="size-5" />} tone={s && s.profit < 0 ? "red" : "green"} label="Kâr" value={s ? tl(s.profit) : "—"} sub={margin == null ? "—" : `Marj %${margin.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`} loading={loading} />
        <Kpi icon={<ShoppingCart className="size-5" />} tone="violet" label="Satılan adet" value={s ? s.units.toLocaleString("tr-TR") : "—"} sub={s && s.realizedOrders ? `Sipariş başı ${(s.units / s.realizedOrders).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} adet` : "—"} loading={loading} />
        <Kpi icon={<Receipt className="size-5" />} tone="amber" label="Sipariş" value={s ? s.orders.toLocaleString("tr-TR") : "—"} sub={s ? `${s.realizedOrders} gerçekleşen${s.cancelled ? ` · ${s.cancelled} iptal/iade` : ""}` : "—"} loading={loading} />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b bg-muted/40 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              <th className="px-3 py-2">Sipariş</th><th className="px-3 py-2">Tarih</th><th className="px-3 py-2">Kanal</th><th className="px-3 py-2">Müşteri</th>
              <th className="px-3 py-2 text-right">Adet</th><th className="px-3 py-2 text-right">Birim</th><th className="px-3 py-2 text-right">Tutar</th><th className="px-3 py-2 text-right">Kâr</th><th className="px-3 py-2">Durum</th>
            </tr></thead>
            <tbody>
              {loading && !data && Array.from({ length: 4 }, (_, i) => <tr key={i}><td colSpan={9} className="px-3 py-2"><div className="vt-skel h-5 rounded" /></td></tr>)}
              {data?.lines.map((l, i) => {
                const st = STATUS[l.status] ?? { label: l.status, tone: "neutral" };
                const href = `/channels/orders?order=${l.orderId}`;
                return (
                  <tr key={`${l.orderId}-${i}`} className={cn("border-b last:border-0 hover:bg-muted/30", loading && "opacity-60")}>
                    <td className="px-3 py-2 font-medium"><Link href={href} className="text-[var(--link)] hover:underline">#{l.number}</Link></td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{l.date ? new Date(l.date).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                    <td className="max-w-40 truncate px-3 py-2">{l.channelName ?? l.source}</td>
                    <td className="max-w-40 truncate px-3 py-2">{l.customer ?? "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.quantity}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{tl(l.unitPrice)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{tl(l.lineTotal)}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums", l.lineProfit != null && l.lineProfit < 0 ? "text-[var(--sev-critical)]" : "text-[var(--sev-success)]")}>{l.lineProfit == null ? "—" : tl(l.lineProfit)}</td>
                    <td className="px-3 py-2"><span className="inline-flex h-5 items-center rounded-full px-2 text-[11px] font-semibold" style={toneStyle(st.tone)}>{st.label}</span></td>
                  </tr>
                );
              })}
              {data && !data.lines.length && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">Bu aralıkta bu ürünün geçtiği sipariş yok.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Tutar ve kâr bu ürünün satırına aittir (siparişteki diğer ürünler hariç). Ciro ve kâr yalnız gerçekleşen siparişlerden hesaplanır; satıra tıklayınca sipariş detayı açılır.</p>
    </div>
  );
}

const TONES = {
  blue: "bg-[color-mix(in_srgb,var(--sev-notice)_12%,transparent)] text-[var(--sev-notice)]",
  green: "bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] text-[var(--sev-success)]",
  red: "bg-[color-mix(in_srgb,var(--sev-critical)_12%,transparent)] text-[var(--sev-critical)]",
  violet: "bg-[color-mix(in_srgb,var(--progress)_12%,transparent)] text-[var(--progress)]",
  amber: "bg-[color-mix(in_srgb,var(--sev-warning)_14%,transparent)] text-[var(--sev-warning-fg)]",
};
function Kpi({ icon, tone, label, value, sub, loading }: { icon: React.ReactNode; tone: keyof typeof TONES; label: string; value: string; sub: string; loading: boolean }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("text-[22px] leading-7 font-bold tracking-tight tabular-nums", loading && "opacity-50")}>{value}</div>
        <div className="truncate text-[11px] text-muted-foreground">{sub}</div>
      </div>
    </div>
  );
}
