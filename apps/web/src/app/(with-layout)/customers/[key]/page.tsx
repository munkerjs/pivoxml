import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone, Receipt, ShoppingBag, Wallet, TrendingUp } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { getCustomer, getCustomerTiers } from "../actions";
import { normEmail } from "@/lib/customers/tiers";
import { SiteInsights, TierAssign } from "./CustomerExtras";

export const dynamic = "force-dynamic";

const SRC_LABEL: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const STATUS_LABEL: Record<string, string> = { pending: "Bekliyor", processing: "Hazırlanıyor", shipped: "Kargoda", delivered: "Teslim", cancelled: "İptal", returned: "İade", refunded: "İade" };
const money = (v: number | null) => `₺${(v ?? 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dt = (v: string | null) => (v ? new Date(v).toLocaleDateString("tr-TR") : "—");

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<{ title: string }> {
  try {
    const { key } = await params;
    const data = await getCustomer(decodeURIComponent(key));
    const c = data?.customer;
    const name = c?.name || c?.email || c?.phone;
    if (!name) return { title: "Müşteri" };
    return { title: name.length > 60 ? `${name.slice(0, 59)}…` : name };
  } catch {
    return { title: "Müşteri" };
  }
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const customerKey = decodeURIComponent(key);
  const [data, tierCfg] = await Promise.all([getCustomer(customerKey), getCustomerTiers()]);
  if (!data) notFound();
  const { customer: c, orders } = data;
  const tierId = c.email ? tierCfg.assignments[normEmail(c.email)] ?? null : null;
  const avg = c.orders > 0 ? c.revenue / c.orders : 0;

  const stats = [
    { icon: ShoppingBag, label: "Sipariş", value: String(c.orders) },
    { icon: Wallet, label: "Toplam Harcama", value: money(c.revenue) },
    { icon: TrendingUp, label: "Net Kâr", value: money(c.profit) },
    { icon: Receipt, label: "Ort. Sepet", value: money(avg) },
  ];

  return (
    <div>
      <PageHeader title={c.name || c.email || c.phone || "Müşteri"} parent="Müşteriler" />
      <Link href="/customers" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Tüm Müşteriler
      </Link>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><s.icon className="size-4" /> {s.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 rounded-lg border bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">İletişim & Bilgi</h3>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-2"><Mail className="size-4 text-muted-foreground" /> {c.email || "—"}</div>
          <div className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" /> {c.phone || "—"}</div>
          <div className="flex items-center gap-2"><Receipt className="size-4 text-muted-foreground" /> Vergi/TC: {c.taxId || "—"}</div>
          <div className="flex items-center gap-2 text-muted-foreground">İlk sipariş: {dt(c.firstOrder)} · Son: {dt(c.lastOrder)}</div>
          <div className="flex flex-wrap items-center gap-1 sm:col-span-2">
            {c.sources.map((s) => <Badge key={s} variant="outline">{SRC_LABEL[s] ?? s}</Badge>)}
          </div>
        </div>
      </div>

      <div className="mb-4 rounded-lg border bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">Müşteri Tipi (kurumsal indirim)</h3>
        <TierAssign email={c.email} current={tierId} tiers={tierCfg.tiers.map((t) => ({ id: t.id, name: t.name, percent: t.percent }))} />
      </div>

      <SiteInsights customerKey={customerKey} />

      <div className="rounded-lg border bg-card">
        <div className="border-b p-3 text-sm font-semibold">Siparişler ({orders.length})</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Sipariş No</th>
                <th className="p-2 font-medium">Kanal</th>
                <th className="p-2 font-medium">Tarih</th>
                <th className="p-2 font-medium">Durum</th>
                <th className="p-2 text-right font-medium">Tutar</th>
                <th className="p-2 text-right font-medium">Net Kâr</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t">
                  <td className="p-2">
                    <Link href={`/channels/orders?q=${encodeURIComponent(o.orderNumber ?? "")}`} className="font-medium hover:underline">
                      #{o.orderNumber ?? "—"}
                    </Link>
                  </td>
                  <td className="p-2">{SRC_LABEL[o.source] ?? o.source}</td>
                  <td className="p-2">{dt(o.orderDate)}</td>
                  <td className="p-2"><Badge variant="secondary">{STATUS_LABEL[o.normalizedStatus] ?? o.normalizedStatus}</Badge></td>
                  <td className="p-2 text-right tabular-nums">{money(o.totalAmount)}</td>
                  <td className="p-2 text-right tabular-nums">{o.profitTotal == null ? "—" : money(o.profitTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
