"use client";
// Siparişler sekmesi: otomatik fiyat (repricing) etkinken gelen siparişler. Fiyat, sipariş içeri alınırken kaleme
// dondurulur → sonradan kural kapansa da hangi siparişin otomatik fiyatla geldiği kaybolmaz.
import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Loader2, Search, ShoppingBag } from "lucide-react";
import type { RepricedOrderRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getRepricedOrders, type CompetitorDashboard } from "./actions";
import { ProductDrawerHost } from "./Comparison";
import { tl } from "./ui";

type SortKey = "date" | "product" | "qty" | "total" | "profit";

const STATUS_LABEL: Record<string, string> = {
  pending: "Bekliyor", processing: "Hazırlanıyor", shipped: "Kargoda", delivered: "Teslim edildi",
  cancelled: "İptal", refunded: "İade", returned: "İade",
};

export function Orders({ data, reload }: { data: CompetitorDashboard; reload: () => void }) {
  const [rows, setRows] = React.useState<RepricedOrderRow[] | null>(null);
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [drawerKey, setDrawerKey] = React.useState<string | null>(null);
  React.useEffect(() => { void getRepricedOrders().then(setRows).catch(() => setRows([])); }, []);

  const byMsc = React.useMemo(() => new Map(data.products.filter((p) => p.mscId).map((p) => [p.mscId!, p.key])), [data.products]);
  const shown = React.useMemo(() => {
    const term = q.trim().toLocaleLowerCase("tr");
    const list = (rows ?? []).filter((r) => !term || [r.orderNumber, r.productName, r.channel, r.ruleName].some((v) => v?.toLocaleLowerCase("tr").includes(term)));
    const val = (r: RepricedOrderRow): number | string => {
      switch (sort.key) {
        case "date": return r.orderDate ?? "";
        case "product": return r.productName ?? "";
        case "qty": return r.quantity;
        case "total": return (r.unitPrice ?? 0) * r.quantity;
        case "profit": return r.lineProfit ?? -Infinity;
      }
    };
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b);
      return (typeof x === "string" ? x.localeCompare(String(y), "tr") : x - (y as number)) * sort.dir;
    });
  }, [rows, q, sort]);

  if (!rows) return <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Siparişler yükleniyor…</div>;

  const live = rows.filter((r) => r.status !== "cancelled" && r.status !== "refunded" && r.status !== "returned");
  const orderCount = new Set(live.map((r) => r.orderId)).size;
  const units = live.reduce((s, r) => s + r.quantity, 0);
  const revenue = live.reduce((s, r) => s + (r.unitPrice ?? 0) * r.quantity, 0);
  const profit = live.reduce((s, r) => s + (r.lineProfit ?? 0), 0);
  const drawer = drawerKey ? data.products.find((p) => p.key === drawerKey) ?? null : null;

  const Th = ({ k, children, right }: { k: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={cn("px-3 py-2", right && "text-right")}>
      <button type="button" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : k === "product" ? 1 : -1 }))}
        className={cn("inline-flex items-center gap-1 hover:text-foreground", sort.key === k && "text-foreground")}>
        {children}{sort.key === k && (sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Sipariş" value={orderCount.toLocaleString("tr-TR")} sub="son 90 gün, iptal/iade hariç" />
        <Stat label="Satılan adet" value={units.toLocaleString("tr-TR")} />
        <Stat label="Ciro" value={tl(revenue)} />
        <Stat label="Net kâr" value={tl(profit)} tone={profit < 0 ? "bad" : undefined} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sipariş no, ürün, site, kural ara" className="pl-8" />
        </div>
        <p className="text-xs text-muted-foreground">Sipariş geldiği anda ürüne otomatik fiyat uygulanıyorduysa burada görünür.</p>
      </div>

      {!rows.length ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          <ShoppingBag className="size-6" />
          Otomatik fiyatla gelen sipariş henüz yok.
          <span className="max-w-md text-xs">Otomatik Fiyatlama kuralı bir ürünün fiyatını değiştirdikten sonra o ürüne gelen siparişler burada listelenir.</span>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <Th k="date">Sipariş</Th><Th k="product">Ürün</Th><Th k="qty" right>Adet</Th>
                <th className="px-3 py-2 text-right">Satış fiyatı</th><th className="px-3 py-2 text-right">Otomatik fiyat</th>
                <Th k="total" right>Tutar</Th><Th k="profit" right>Kâr</Th><th className="px-3 py-2">Kural</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((r, i) => {
                const key = r.mscId ? byMsc.get(r.mscId) : undefined;
                const dead = r.status === "cancelled" || r.status === "refunded" || r.status === "returned";
                return (
                  <tr key={`${r.orderId}-${i}`} className={cn(dead && "opacity-60")}>
                    <td className="px-3 py-2">
                      <Link href={`/channels/orders?order=${r.orderId}`} className="font-medium text-[var(--link)] hover:underline">#{r.orderNumber ?? "—"}</Link>
                      <div className="text-[11px] text-muted-foreground">{r.orderDate ? new Date(r.orderDate).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—"} · {r.channel ?? r.source} · {STATUS_LABEL[r.status] ?? r.status}</div>
                    </td>
                    <td className="max-w-[320px] px-3 py-2">
                      {key ? <button type="button" onClick={() => setDrawerKey(key)} className="line-clamp-2 text-left font-medium text-[var(--link)] hover:underline">{r.productName}</button>
                        : r.mscId ? <Link href={`/msc/${r.mscId}`} className="line-clamp-2 font-medium hover:underline">{r.productName}</Link>
                        : <span className="line-clamp-2">{r.productName ?? "—"}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.quantity}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{tl(r.unitPrice)}</td>
                    <td className="px-3 py-2 text-right tabular-nums"><div>{tl(r.repricePrice)}</div><div className="text-[11px] text-muted-foreground">KDV hariç</div></td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{tl((r.unitPrice ?? 0) * r.quantity)}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums", r.lineProfit != null && r.lineProfit < 0 && "text-[var(--sev-critical)]")}>{tl(r.lineProfit)}</td>
                    <td className="px-3 py-2 text-xs">{r.ruleName ?? <span className="text-muted-foreground">Silinmiş kural</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ProductDrawerHost product={drawer} data={data} reload={reload} onClose={() => setDrawerKey(null)} />
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn("text-xl font-semibold tabular-nums", tone === "bad" && "text-[var(--sev-critical)]")}>{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
