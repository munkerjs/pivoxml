"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, RefreshCw, X, SlidersHorizontal, ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { fetchSiteOrders, fetchPoolCosts, type WooOrder } from "../[id]/actions";
import { fetchMpOrders } from "../../marketplaces/actions";

interface Channel { id: string; name: string }
interface Marketplace { id: string; name: string; type: string }
interface Row extends WooOrder { channelId: string; channelName: string; kind: "site" | "marketplace"; mpLabel?: string }

const MP_LABEL: Record<string, string> = { trendyol: "Trendyol" };

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  completed: { label: "Tamamlandı", variant: "success" },
  processing: { label: "Hazırlanıyor", variant: "outline" },
  "on-hold": { label: "Beklemede", variant: "secondary" },
  pending: { label: "Ödeme bekliyor", variant: "secondary" },
  cancelled: { label: "İptal", variant: "destructive" },
  refunded: { label: "İade", variant: "destructive" },
  failed: { label: "Başarısız", variant: "destructive" },
  // Pazaryeri (Trendyol) durumları
  Created: { label: "Yeni", variant: "outline" },
  Picking: { label: "Hazırlanıyor", variant: "outline" },
  Invoiced: { label: "Faturalandı", variant: "secondary" },
  Shipped: { label: "Kargoda", variant: "secondary" },
  AtCollectionPoint: { label: "Teslim Noktasında", variant: "secondary" },
  Delivered: { label: "Teslim Edildi", variant: "success" },
  Cancelled: { label: "İptal", variant: "destructive" },
  UnDelivered: { label: "Teslim Edilemedi", variant: "destructive" },
  Returned: { label: "İade", variant: "destructive" },
  UnSupplied: { label: "Tedarik Edilemedi", variant: "destructive" },
};
// Gerçekleşmemiş gelir: ciro + kâr toplamlarına GİRMEZ (Woo + pazaryeri iptal/iade/başarısız durumları).
const DEAD_STATUS = new Set(["cancelled", "refunded", "failed", "trash", "Cancelled", "Returned", "UnDelivered", "UnSupplied"]);
const fmtDate = (d: string) => (d ? new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");
const fmtMoney = (v: string, cur: string) => `${cur === "TRY" ? "₺" : cur + " "}${parseFloat(v || "0").toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Filters {
  status: string; site: string; origin: string; customer: string; email: string; number: string;
  min: string; max: string; from: string; to: string; kind: string;
}
const EMPTY: Filters = { status: "", site: "", origin: "", customer: "", email: "", number: "", min: "", max: "", from: "", to: "", kind: "" };

export function AllOrders({ channels, marketplaces = [] }: { channels: Channel[]; marketplaces?: Marketplace[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [costs, setCosts] = useState<Record<string, { costTry: number | null }>>({});
  const [f, setF] = useState<Filters>(EMPTY);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((p) => ({ ...p, [k]: v }));

  const load = async () => {
    setLoading(true); setErrors([]);
    const [results, mpResults] = await Promise.all([
      Promise.all(channels.map(async (c) => {
        const r = await fetchSiteOrders(c.id, 1);
        return { channel: c, orders: r.ok ? (r.orders ?? []) : [], error: r.ok ? undefined : r.error };
      })),
      Promise.all(marketplaces.map(async (m) => {
        const r = await fetchMpOrders(m.id, { days: 30 });
        return { mp: m, orders: r.ok ? (r.items ?? []) : [], error: r.ok ? undefined : r.error };
      })),
    ]);
    const merged: Row[] = [];
    const errs: string[] = [];
    for (const res of results) {
      if (res.error) errs.push(`${res.channel.name}: ${res.error}`);
      for (const o of res.orders) merged.push({ ...o, channelId: res.channel.id, channelName: res.channel.name, kind: "site" });
    }
    for (const res of mpResults) {
      if (res.error) errs.push(`${res.mp.name}: ${res.error}`);
      for (const o of res.orders) merged.push({
        id: 0, number: o.orderNumber, status: o.status,
        total: String(o.totalPrice), currency: o.currency,
        customer: o.customer, email: "", origin: MP_LABEL[res.mp.type] ?? res.mp.type,
        date: o.orderDate ? new Date(o.orderDate).toISOString() : "",
        channelId: res.mp.id, channelName: res.mp.name, kind: "marketplace", mpLabel: MP_LABEL[res.mp.type] ?? res.mp.type,
      });
    }
    merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setRows(merged); setErrors(errs); setLoading(false);
    // Kâr hesabı: site siparişlerinin SKU'larını havuzla eşleştirip net maliyet çek (XML tabanlı eşleşenler).
    const skus = [...new Set(merged.filter((r) => r.kind === "site").flatMap((r) => (r.items ?? []).map((it) => it.sku)).filter(Boolean))];
    if (skus.length) fetchPoolCosts(skus).then(setCosts).catch(() => {});
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const origins = useMemo(() => [...new Set(rows.map((r) => r.origin).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr")), [rows]);
  const statusesInData = useMemo(() => [...new Set(rows.map((r) => r.status).filter(Boolean))], [rows]);

  const shown = useMemo(() => rows.filter((r) => {
    if (f.kind && r.kind !== f.kind) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.site && r.channelId !== f.site) return false;
    if (f.origin && r.origin !== f.origin) return false;
    if (f.customer && !r.customer.toLocaleLowerCase("tr").includes(f.customer.toLocaleLowerCase("tr"))) return false;
    if (f.email && !r.email.toLocaleLowerCase("tr").includes(f.email.toLocaleLowerCase("tr"))) return false;
    if (f.number && !r.number.includes(f.number.trim())) return false;
    const tot = parseFloat(r.total || "0");
    if (f.min && tot < parseFloat(f.min)) return false;
    if (f.max && tot > parseFloat(f.max)) return false;
    const t = new Date(r.date).getTime();
    if (f.from && t < new Date(f.from).getTime()) return false;
    if (f.to && t > new Date(f.to).getTime() + 86399999) return false;
    return true;
    // Varsayılan sıralama: en yeni sipariş üstte.
  }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()), [rows, f]);

  const activeCount = Object.values(f).filter((v) => v !== "").length;

  // İptal/iade/başarısız siparişler ciroya + kâra GİRMEZ (gerçekleşmemiş gelir). Woo + pazaryeri durumları.
  const isRevenue = (o: Row) => !DEAD_STATUS.has(o.status);

  // Kâr = Σ (satır satış KDV hariç − net maliyet × adet), yalnız havuzda eşleşen kalemler. Site + TRY + gerçekleşen.
  const orderProfit = (o: Row): { value: number; partial: boolean } | null => {
    if (o.kind !== "site" || !isRevenue(o) || (o.currency && o.currency !== "TRY") || !o.items?.length) return null;
    let revenue = 0, cost = 0, matched = 0;
    for (const it of o.items) {
      const c = it.sku ? costs[it.sku]?.costTry : null;
      if (c != null) { revenue += it.total; cost += c * it.qty; matched++; }
    }
    if (matched === 0) return null;
    return { value: revenue - cost, partial: matched < o.items.length };
  };
  const totalProfit = useMemo(() => shown.reduce((s, o) => s + (orderProfit(o)?.value ?? 0), 0), [shown, costs]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasProfit = useMemo(() => shown.some((o) => orderProfit(o) != null), [shown, costs]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalRevenue = useMemo(() => shown.reduce((s, o) => s + (isRevenue(o) ? (parseFloat(o.total || "0") || 0) : 0), 0), [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sayfalama (istemci tarafı).
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [f]);
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const paged = shown.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Toplam Potansiyel Kâr</div>
          <div className={`text-2xl font-bold tabular-nums ${!hasProfit ? "text-muted-foreground" : totalProfit < 0 ? "text-destructive" : "text-emerald-600"}`}>{hasProfit ? `${totalProfit > 0 ? "+" : ""}${fmtMoney(String(totalProfit), "TRY")}` : "—"}</div>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Toplam Ciro</div>
          <div className="text-2xl font-bold tabular-nums">{fmtMoney(String(totalRevenue), "TRY")}</div>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Sipariş Sayısı</div>
          <div className="text-2xl font-bold tabular-nums">{shown.length.toLocaleString("tr-TR")}</div>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Tarih Aralığı</div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Input type="date" value={f.from} onChange={(e) => set("from", e.target.value)} className="h-8 px-2 text-xs" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" value={f.to} onChange={(e) => set("to", e.target.value)} className="h-8 px-2 text-xs" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-4" /> Filtreler {activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
        </Button>
        {activeCount > 0 && <Button variant="ghost" size="sm" onClick={() => setF(EMPTY)}><X className="size-4" /> Temizle</Button>}
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} / {rows.length} sipariş</span>
      </div>

      <Offcanvas
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Sipariş Filtreleri"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => setF(EMPTY)} disabled={activeCount === 0}><X className="size-4" /> Temizle</Button>
            <Button size="sm" onClick={() => setFiltersOpen(false)}>Uygula ({shown.length})</Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-3">
          <Field label="Kanal Türü"><SearchSelect value={f.kind} onChange={(v) => set("kind", v)} options={[{ value: "site", label: "Site" }, { value: "marketplace", label: "Pazaryeri" }]} /></Field>
          <Field label="Sipariş Durumu"><SearchSelect value={f.status} onChange={(v) => set("status", v)} options={statusesInData.map((s) => ({ value: s, label: STATUS[s]?.label ?? s }))} /></Field>
          <Field label="Site / Pazaryeri"><SearchSelect value={f.site} onChange={(v) => set("site", v)} options={[...channels.map((c) => ({ value: c.id, label: c.name })), ...marketplaces.map((m) => ({ value: m.id, label: `${m.name} (Pazaryeri)` }))]} /></Field>
          <Field label="Menşe Kaynağı"><SearchSelect value={f.origin} onChange={(v) => set("origin", v)} options={origins.map((o) => ({ value: o, label: o }))} /></Field>
          <Field label="Sipariş No"><Input value={f.number} onChange={(e) => set("number", e.target.value)} /></Field>
          <Field label="Müşteri Adı"><Input value={f.customer} onChange={(e) => set("customer", e.target.value)} /></Field>
          <Field label="E-Posta"><Input value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
          <Field label="Tutar Aralığı">
            <div className="flex items-center gap-2">
              <Input type="number" placeholder="min" value={f.min} onChange={(e) => set("min", e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="number" placeholder="max" value={f.max} onChange={(e) => set("max", e.target.value)} />
            </div>
          </Field>
          <p className="text-xs text-muted-foreground">Tarih aralığı üstteki kartta seçilir.</p>
        </div>
      </Offcanvas>

      {errors.length > 0 && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
          {errors.map((e, i) => <div key={i}>{e}</div>)}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Site</th>
              <th className="px-3 py-2 font-medium">Sipariş</th>
              <th className="px-3 py-2 font-medium">Müşteri</th>
              <th className="px-3 py-2 font-medium">Menşe</th>
              <th className="px-3 py-2 font-medium">Durum</th>
              <th className="px-3 py-2 text-right font-medium">Tutar</th>
              <th className="px-3 py-2 text-right font-medium">Kâr</th>
              <th className="px-3 py-2 font-medium">Tarih</th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">Sipariş bulunamadı.</td></tr>}
            {paged.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
              const readOnly = o.origin === "SmartStore" || o.kind === "marketplace"; // SmartStore + pazaryeri salt-okunur
              return (
                <tr key={`${o.channelId}-${o.kind}-${o.number}`} className="border-t">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      {o.kind === "marketplace"
                        ? <Link href={`/marketplaces/${o.channelId}`} className="hover:underline">{o.channelName}</Link>
                        : o.channelName}
                      {o.kind === "marketplace" && <><Badge variant="secondary">Pazaryeri</Badge><Badge variant="outline">{o.mpLabel}</Badge></>}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {readOnly
                      ? <span className="font-medium">#{o.number}</span>
                      : <Link href={`/channels/${o.channelId}/orders/${o.id}`} className="font-medium text-primary hover:underline">#{o.number}</Link>}
                  </td>
                  <td className="px-3 py-2">
                    <div>{o.customer || "—"}</div>
                    {o.email && <div className="text-xs text-muted-foreground">{o.email}</div>}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{o.origin}</td>
                  <td className="px-3 py-2"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtMoney(o.total, o.currency)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {(() => {
                      const p = orderProfit(o);
                      if (!p) return <span className="text-muted-foreground">—</span>;
                      return <span className={`font-medium ${p.value < 0 ? "text-destructive" : "text-emerald-600"}`} title={p.partial ? "Bazı kalemler havuzda eşleşmedi — maliyet hariç, kâr eksik hesaplandı" : "Satış (KDV hariç) − net maliyet (havuz)"}>{p.value > 0 ? "+" : ""}{fmtMoney(String(p.value), "TRY")}{p.partial ? " *" : ""}</span>;
                    })()}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{fmtDate(o.date)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {shown.length > PAGE_SIZE && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Sayfa {page + 1}/{pageCount} · {shown.length} sipariş</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}><ChevronLeft className="size-4" /> Önceki</Button>
            <Button variant="outline" size="sm" disabled={page + 1 >= pageCount} onClick={() => setPage((p) => p + 1)}>Sonraki <ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label>{children}</div>;
}
