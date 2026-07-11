"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, RefreshCw, X, SlidersHorizontal, ChevronLeft, ChevronRight, BarChart3, Store, ChevronsUpDown, ChevronUp, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { fetchSiteOrders, fetchPoolCosts, fetchMscCostBasis, type WooOrder } from "../[id]/actions";
import { fetchMpOrders } from "../../marketplaces/actions";
import type { MpOrderLine } from "@/lib/marketplace/types";
import { SendToShopModal, type SendOrderInfo } from "./SendToShopModal";

interface Channel { id: string; name: string }
interface Marketplace { id: string; name: string; type: string }
interface Row extends WooOrder { channelId: string; channelName: string; kind: "site" | "marketplace"; mpLabel?: string; lines?: MpOrderLine[] }

const MP_LABEL: Record<string, string> = { trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };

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
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type RangePreset = "30" | "month" | "custom";
/** Preset → {from,to}. "30" = son 30 gün (bugün dahil), "month" = ayın 1'i → bugün. */
function presetRange(p: "30" | "month"): { from: string; to: string } {
  const today = new Date();
  const from = new Date();
  if (p === "30") from.setDate(from.getDate() - 29); else from.setDate(1);
  return { from: isoDay(from), to: isoDay(today) };
}

type SortKey = "channel" | "number" | "customer" | "origin" | "status" | "total" | "profit" | "date";

interface Filters {
  status: string; site: string; origin: string; customer: string; email: string; number: string;
  min: string; max: string; from: string; to: string; kind: string;
}
const EMPTY: Filters = { status: "", site: "", origin: "", customer: "", email: "", number: "", min: "", max: "", from: "", to: "", kind: "" };

export function AllOrders({ channels, marketplaces = [] }: { channels: Channel[]; marketplaces?: Marketplace[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [costs, setCosts] = useState<Record<string, { costTry: number | null }>>({}); // havuz yedeği (SKU→net maliyet)
  const [mscCosts, setMscCosts] = useState<Record<string, { byWoo: Record<number, number>; bySku: Record<string, number> }>>({}); // kanal→MSC maliyeti
  const [f, setF] = useState<Filters>(() => ({ ...EMPTY, ...presetRange("30") })); // varsayılan: son 30 gün
  const [rangePreset, setRangePreset] = useState<RangePreset>("30");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: false }));
  const [sendOrder, setSendOrder] = useState<SendOrderInfo | null>(null); // "Dükkâna Gönder" modalı
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((p) => ({ ...p, [k]: v }));
  const applyPreset = (p: "30" | "month") => { setF((prev) => ({ ...prev, ...presetRange(p) })); setRangePreset(p); };
  const setDate = (k: "from" | "to", v: string) => { set(k, v); setRangePreset("custom"); };
  // Filtreleri temizle ama tarih aralığını KORU (tarih artık ayrı bir kontrol, filtre chip'i değil).
  const clearFilters = () => setF((p) => ({ ...EMPTY, from: p.from, to: p.to }));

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
        lines: o.lines,
      });
    }
    merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setRows(merged); setErrors(errs); setLoading(false);
    // Kâr hesabı — maliyet ÖNCELİĞİ: ürün kartının (MSC) net maliyeti; yoksa havuz eşleşmesi (yedek).
    const siteRows = merged.filter((r) => r.kind === "site");
    const skus = [...new Set(siteRows.flatMap((r) => (r.items ?? []).map((it) => it.sku)).filter(Boolean))];
    if (skus.length) fetchPoolCosts(skus).then(setCosts).catch(() => {}); // yedek
    // Kanal bazında MSC maliyeti (Woo ürün-id → MSC; SKU yedek). Manuel ürünleri de kapsar.
    const byChannel = new Map<string, Row[]>();
    for (const r of siteRows) { const a = byChannel.get(r.channelId) ?? []; a.push(r); byChannel.set(r.channelId, a); }
    for (const [cid, rows2] of byChannel) {
      const pids = [...new Set(rows2.flatMap((r) => (r.items ?? []).map((it) => it.productId)).filter(Boolean))];
      const csk = [...new Set(rows2.flatMap((r) => (r.items ?? []).map((it) => it.sku)).filter(Boolean))];
      fetchMscCostBasis(cid, pids, csk).then((res) => setMscCosts((prev) => ({ ...prev, [cid]: res }))).catch(() => {});
    }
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

  // Tarih aralığı ayrı bir kontrol olduğundan filtre sayacına dahil edilmez.
  const activeCount = (Object.keys(f) as (keyof Filters)[]).filter((k) => k !== "from" && k !== "to" && f[k] !== "").length;

  // İptal/iade/başarısız siparişler ciroya + kâra GİRMEZ (gerçekleşmemiş gelir). Woo + pazaryeri durumları.
  const isRevenue = (o: Row) => !DEAD_STATUS.has(o.status);

  // Kâr = Σ (satır satış KDV hariç − net maliyet × adet), yalnız havuzda eşleşen kalemler. Site + TRY + gerçekleşen.
  const orderProfit = (o: Row): { value: number; partial: boolean } | null => {
    if (o.kind !== "site" || !isRevenue(o) || (o.currency && o.currency !== "TRY") || !o.items?.length) return null;
    const mc = mscCosts[o.channelId];
    let revenue = 0, cost = 0, matched = 0;
    for (const it of o.items) {
      // Öncelik: MSC (Woo id → sonra SKU); yoksa havuz yedeği.
      const c = mc?.byWoo[it.productId] ?? (it.sku ? mc?.bySku[it.sku] : undefined) ?? (it.sku ? costs[it.sku]?.costTry ?? undefined : undefined);
      if (c != null) { revenue += it.total; cost += c * it.qty; matched++; }
    }
    if (matched === 0) return null;
    return { value: revenue - cost, partial: matched < o.items.length };
  };
  const totalProfit = useMemo(() => shown.reduce((s, o) => s + (orderProfit(o)?.value ?? 0), 0), [shown, costs, mscCosts]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasProfit = useMemo(() => shown.some((o) => orderProfit(o) != null), [shown, costs, mscCosts]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalRevenue = useMemo(() => shown.reduce((s, o) => s + (isRevenue(o) ? (parseFloat(o.total || "0") || 0) : 0), 0), [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  // Günlük ciro (gerçekleşen siparişler): tarih aralığındaki her gün için topla — boş günler 0.
  const daily = useMemo(() => {
    const map = new Map<string, { revenue: number; orders: number }>();
    for (const o of shown) {
      if (!isRevenue(o) || !o.date) continue;
      const day = isoDay(new Date(o.date));
      const cur = map.get(day) ?? { revenue: 0, orders: 0 };
      cur.revenue += parseFloat(o.total || "0") || 0; cur.orders += 1; map.set(day, cur);
    }
    const times = shown.map((o) => new Date(o.date).getTime()).filter((t) => !isNaN(t));
    const start = f.from ? new Date(f.from) : (times.length ? new Date(Math.min(...times)) : null);
    const end = f.to ? new Date(f.to) : new Date();
    const out: { date: string; revenue: number; orders: number }[] = [];
    if (start) for (let d = new Date(start), i = 0; d <= end && i < 400; d.setDate(d.getDate() + 1), i++) {
      const key = isoDay(d); const v = map.get(key) ?? { revenue: 0, orders: 0 };
      out.push({ date: key, ...v });
    }
    return out;
  }, [shown, f.from, f.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayMax = Math.max(0, ...daily.map((d) => d.revenue));

  // Sıralama (istemci tarafı — tüm veri elde). Kâr sıralaması hesaplanan değerle yapılır.
  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    const cmp = (a: Row, b: Row): number => {
      switch (sort.key) {
        case "channel": return a.channelName.localeCompare(b.channelName, "tr") * dir;
        case "number": return a.number.localeCompare(b.number, "tr", { numeric: true }) * dir;
        case "customer": return (a.customer || "").localeCompare(b.customer || "", "tr") * dir;
        case "origin": return (a.origin || "").localeCompare(b.origin || "", "tr") * dir;
        case "status": return (STATUS[a.status]?.label ?? a.status).localeCompare(STATUS[b.status]?.label ?? b.status, "tr") * dir;
        case "total": return ((parseFloat(a.total || "0") || 0) - (parseFloat(b.total || "0") || 0)) * dir;
        case "profit": return ((orderProfit(a)?.value ?? -Infinity) - (orderProfit(b)?.value ?? -Infinity)) * dir;
        case "date": default: return (new Date(a.date).getTime() - new Date(b.date).getTime()) * dir;
      }
    };
    return [...shown].sort(cmp);
  }, [shown, sort, costs, mscCosts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sayfalama (istemci tarafı).
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [f, sort]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const paged = sorted.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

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
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Tarih Aralığı</span>
            <div className="flex gap-1">
              {([["30", "30 Gün"], ["month", "Bu Ay"]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => applyPreset(k)}
                  className={`rounded px-1.5 py-0.5 text-xs ${rangePreset === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Input type="date" value={f.from} onChange={(e) => setDate("from", e.target.value)} className="h-8 px-2 text-xs" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" value={f.to} onChange={(e) => setDate("to", e.target.value)} className="h-8 px-2 text-xs" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-4" /> Filtreler {activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
        </Button>
        {activeCount > 0 && <Button variant="ghost" size="sm" onClick={clearFilters}><X className="size-4" /> Temizle</Button>}
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        <Button variant={showChart ? "secondary" : "outline"} size="sm" onClick={() => setShowChart((s) => !s)}><BarChart3 className="size-4" /> Grafikte Gör</Button>
        <span className="ml-auto text-sm text-muted-foreground">{shown.length} / {rows.length} sipariş</span>
      </div>

      {showChart && (
        <div className="rounded-md border bg-card p-4">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><BarChart3 className="size-4 text-primary" /> Günlük Ciro <span className="text-xs font-normal text-muted-foreground">(iptal/iade hariç)</span></h3>
          {daily.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Seçili aralıkta veri yok.</p>
          ) : (
            <>
              {(() => {
                const n = daily.length;
                const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
                const y = (v: number) => 100 - (dayMax > 0 ? (v / dayMax) * 92 : 0) - 4; // 4-96 arası, üst/alt pay
                const line = daily.map((d, i) => `${x(i).toFixed(2)},${y(d.revenue).toFixed(2)}`).join(" ");
                const area = `0,100 ${line} 100,100`;
                return (
                  <div className="relative h-40 w-full">
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
                      <polygon points={area} fill="var(--primary)" opacity="0.12" />
                      <polyline points={line} fill="none" stroke="var(--primary)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
                      {daily.map((d, i) => (
                        <circle key={d.date} cx={x(i)} cy={y(d.revenue)} r="1.6" fill="var(--primary)" vectorEffect="non-scaling-stroke">
                          <title>{`${new Date(d.date).toLocaleDateString("tr-TR")} · ${fmtMoney(String(d.revenue), "TRY")} · ${d.orders} sipariş`}</title>
                        </circle>
                      ))}
                    </svg>
                  </div>
                );
              })()}
              <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                <span>{new Date(daily[0].date).toLocaleDateString("tr-TR")}</span>
                <span>Toplam: {fmtMoney(String(totalRevenue), "TRY")}</span>
                <span>{new Date(daily[daily.length - 1].date).toLocaleDateString("tr-TR")}</span>
              </div>
            </>
          )}
        </div>
      )}

      <Offcanvas
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Sipariş Filtreleri"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={clearFilters} disabled={activeCount === 0}><X className="size-4" /> Temizle</Button>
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
              <Th k="channel" sort={sort} onSort={toggleSort}>Site</Th>
              <Th k="number" sort={sort} onSort={toggleSort}>Sipariş</Th>
              <Th k="customer" sort={sort} onSort={toggleSort}>Müşteri</Th>
              <Th k="origin" sort={sort} onSort={toggleSort}>Menşe</Th>
              <Th k="status" sort={sort} onSort={toggleSort}>Durum</Th>
              <Th k="total" sort={sort} onSort={toggleSort} align="right">Tutar</Th>
              <Th k="profit" sort={sort} onSort={toggleSort} align="right">Kâr</Th>
              <Th k="date" sort={sort} onSort={toggleSort}>Tarih</Th>
              <th className="px-3 py-1.5 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">Sipariş bulunamadı.</td></tr>}
            {paged.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, variant: "secondary" as const };
              const readOnly = o.origin === "SmartStore" || o.kind === "marketplace"; // SmartStore + pazaryeri salt-okunur
              return (
                <tr key={`${o.channelId}-${o.kind}-${o.number}`} className="border-t">
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-1.5">
                      {o.kind === "marketplace"
                        ? <Link href={`/marketplaces/${o.channelId}`} className="hover:underline">{o.channelName}</Link>
                        : o.channelName}
                      {o.kind === "marketplace" && <><Badge variant="secondary">Pazaryeri</Badge><Badge variant="outline">{o.mpLabel}</Badge></>}
                    </div>
                  </td>
                  <td className="px-3 py-1.5">
                    {readOnly
                      ? <span className="font-medium">#{o.number}</span>
                      : <Link href={`/channels/${o.channelId}/orders/${o.id}`} className="font-medium text-primary hover:underline">#{o.number}</Link>}
                  </td>
                  <td className="px-3 py-1.5">
                    <div>{o.customer || "—"}</div>
                    {o.email && <div className="text-xs text-muted-foreground">{o.email}</div>}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">{o.origin}</td>
                  <td className="px-3 py-1.5"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(o.total, o.currency)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {(() => {
                      const p = orderProfit(o);
                      if (!p) return <span className="text-muted-foreground">—</span>;
                      return <span className={`font-medium ${p.value < 0 ? "text-destructive" : "text-emerald-600"}`} title={p.partial ? "Bazı kalemler havuzda eşleşmedi — maliyet hariç, kâr eksik hesaplandı" : "Satış (KDV hariç) − net maliyet (havuz)"}>{p.value > 0 ? "+" : ""}{fmtMoney(String(p.value), "TRY")}{p.partial ? " *" : ""}</span>;
                    })()}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">{fmtDate(o.date)}</td>
                  <td className="px-3 py-1.5 text-right">
                    {o.kind === "marketplace" && (o.lines?.length ?? 0) > 0 && (
                      <Button variant="ghost" size="sm" onClick={() => setSendOrder({ number: o.number, customer: o.customer, channelId: o.channelId, lines: o.lines ?? [] })}>
                        <Store className="size-4" /> Dükkâna Gönder
                      </Button>
                    )}
                  </td>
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

      <SendToShopModal order={sendOrder} onClose={() => setSendOrder(null)} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label>{children}</div>;
}

function Th({ k, sort, onSort, align, children }: { k: SortKey; sort: { key: SortKey; desc: boolean }; onSort: (k: SortKey) => void; align?: "right"; children: React.ReactNode }) {
  const active = sort.key === k;
  return (
    <th className={`px-3 py-1.5 font-medium ${align === "right" ? "text-right" : ""}`}>
      <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-1 hover:text-foreground ${align === "right" ? "flex-row-reverse" : ""}`}>
        {children}
        {active ? (sort.desc ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />) : <ChevronsUpDown className="size-3.5 opacity-40" />}
      </button>
    </th>
  );
}
