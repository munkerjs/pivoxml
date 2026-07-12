"use client";
// Sipariş Havuzu (DB-tabanlı): worker'ın tüm kanallardan senkronladığı siparişler tek listede.
// Sunucu-sayfalı + filtreli + özet/kâr kartları + grafik + tekil detay + "Dükkâna Gönder".
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, RefreshCw, X, SlidersHorizontal, ChevronLeft, ChevronRight, BarChart3, Store, ChevronsUpDown, ChevronUp, ChevronDown, Eye, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { Modal } from "@/components/ui/Modal";
import type { OrderPoolRow, OrderPoolDetailRow, OrderSourceKind, OrderStatusKind } from "@velocity/db";
import { SendToShopModal, type SendOrderInfo } from "./SendToShopModal";
import { listOrdersAction, orderStatsAction, orderDailyAction, getOrderAction, syncOrdersNowAction, setWooOrdersStatusAction, type OrderGridFilters } from "./orderPoolActions";

// Havuzdan yönetilebilen Woo hedef durumları (Faz 2). Pazaryeri yönetimi henüz panelinden.
const WOO_STATUS_OPTIONS: { v: string; label: string }[] = [
  { v: "processing", label: "Hazırlanıyor" }, { v: "completed", label: "Tamamlandı" },
  { v: "on-hold", label: "Beklemede" }, { v: "pending", label: "Ödeme bekliyor" },
  { v: "cancelled", label: "İptal" }, { v: "refunded", label: "İade" },
];

interface Channel { id: string; name: string; type: string }

const SRC: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const isMp = (s: string) => s === "trendyol" || s === "hepsiburada" || s === "n11";
const STATUS: Record<OrderStatusKind, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "Bekliyor", variant: "secondary" },
  processing: { label: "Hazırlanıyor", variant: "outline" },
  shipped: { label: "Kargoda", variant: "secondary" },
  delivered: { label: "Teslim/Tamamlandı", variant: "success" },
  cancelled: { label: "İptal", variant: "destructive" },
  returned: { label: "İade", variant: "destructive" },
  refunded: { label: "İade/Ret", variant: "destructive" },
};
const STATUS_KEYS = Object.keys(STATUS) as OrderStatusKind[];
const fmtDate = (d: Date | null) => (d ? new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");
const fmtMoney = (v: number | string | null, cur = "TRY") => `${cur === "TRY" ? "₺" : cur + " "}${(typeof v === "string" ? parseFloat(v || "0") : v ?? 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type RangePreset = "30" | "month" | "custom";
function presetRange(p: "30" | "month"): { from: string; to: string } {
  const today = new Date(); const from = new Date();
  if (p === "30") from.setDate(from.getDate() - 29); else from.setDate(1);
  return { from: isoDay(from), to: isoDay(today) };
}
type SortKey = "customer" | "status" | "total" | "profit" | "date";
const PAGE_SIZE = 25;

interface Filters { source: string; status: string; channelId: string; min: string; max: string; from: string; to: string; search: string }
const EMPTY: Filters = { source: "", status: "", channelId: "", min: "", max: "", from: "", to: "", search: "" };

export function AllOrders({ channels }: { channels: Channel[] }) {
  const chMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const [rows, setRows] = useState<OrderPoolRow[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({ count: 0, revenue: 0, cost: 0, profit: 0 });
  const [daily, setDaily] = useState<{ day: string; revenue: number; orders: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [f, setF] = useState<Filters>(() => ({ ...EMPTY, ...presetRange("30") }));
  const [rangePreset, setRangePreset] = useState<RangePreset>("30");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const [page, setPage] = useState(0);
  const [sendOrder, setSendOrder] = useState<SendOrderInfo | null>(null);
  const [detail, setDetail] = useState<OrderPoolDetailRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const [applying, setApplying] = useState(false);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => { setF((p) => ({ ...p, [k]: v })); setPage(0); };
  const toggleSort = (key: SortKey) => { setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: false })); setPage(0); };
  const applyPreset = (p: "30" | "month") => { setF((prev) => ({ ...prev, ...presetRange(p) })); setRangePreset(p); setPage(0); };
  const setDate = (k: "from" | "to", v: string) => { set(k, v); setRangePreset("custom"); };
  const clearFilters = () => { setF((p) => ({ ...EMPTY, from: p.from, to: p.to })); setPage(0); };

  const gridFilters: OrderGridFilters = useMemo(() => ({
    source: (f.source || undefined) as OrderSourceKind | undefined,
    normalizedStatus: (f.status || undefined) as OrderStatusKind | undefined,
    channelId: f.channelId || undefined,
    from: f.from || undefined, to: f.to || undefined,
    minAmount: f.min || undefined, maxAmount: f.max || undefined,
  }), [f.source, f.status, f.channelId, f.from, f.to, f.min, f.max]);

  const load = useCallback(async () => {
    setLoading(true);
    const q = { pageIndex: page, pageSize: PAGE_SIZE, sorting: [{ id: sort.key, desc: sort.desc }], globalFilter: f.search };
    const [list, st, dy] = await Promise.all([
      listOrdersAction(q, gridFilters),
      orderStatsAction(gridFilters, f.search),
      showChart ? orderDailyAction(gridFilters, f.search) : Promise.resolve([]),
    ]);
    setRows(list.rows); setTotal(list.total); setStats(st); if (showChart) setDaily(dy);
    setSelected(new Set());
    setLoading(false);
  }, [page, sort, f.search, gridFilters, showChart]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const syncNow = async () => {
    setSyncing(true);
    const r = await syncOrdersNowAction(30);
    setSyncing(false);
    if (!r.ok) { toast.error(r.error ?? "Senkron başarısız"); return; }
    const failed = (r.channels ?? []).filter((c) => !c.ok);
    toast.success(`${r.total ?? 0} sipariş güncellendi${failed.length ? ` · ${failed.length} kanal hata verdi` : ""}`);
    if (failed.length) failed.forEach((c) => toast.error(`${SRC[c.type] ?? c.type}: ${c.error}`));
    load();
  };

  const openDetail = async (id: string) => {
    setDetailLoading(true); setDetail(null);
    const d = await getOrderAction(id);
    setDetailLoading(false);
    if (d) setDetail(d); else toast.error("Sipariş bulunamadı");
  };
  const sendToShop = async (o: OrderPoolRow) => {
    const d = await getOrderAction(o.id);
    if (!d || !d.items.length) { toast.error("Sipariş kalemleri bulunamadı"); return; }
    setSendOrder({
      number: o.orderNumber ?? o.externalOrderNo, customer: o.customerName ?? "—", channelId: o.channelId ?? "",
      lines: d.items.map((it) => ({ productName: it.productName ?? "—", barcode: it.barcode, quantity: it.quantity, price: parseFloat(it.unitPrice ?? "0") || 0 })),
    });
  };

  // Toplu yönetim: yalnız WooCommerce satırları seçilebilir (pazaryeri yönetimi Faz 2'nin sonrası).
  const wooIds = useMemo(() => rows.filter((r) => r.source === "woocommerce").map((r) => r.id), [rows]);
  const allWooSelected = wooIds.length > 0 && wooIds.every((id) => selected.has(id));
  const toggleOne = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => setSelected((s) => (allWooSelected ? new Set() : new Set(wooIds)));
  const applyBulk = async () => {
    if (!bulkStatus || selected.size === 0) return;
    setApplying(true);
    const r = await setWooOrdersStatusAction([...selected], bulkStatus);
    setApplying(false);
    if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); (r.errors ?? []).forEach((e) => toast.error(e)); return; }
    toast.success(`${r.updated} sipariş "${WOO_STATUS_OPTIONS.find((o) => o.v === bulkStatus)?.label}" olarak güncellendi${r.skipped ? ` · ${r.skipped} pazaryeri atlandı` : ""}`);
    (r.errors ?? []).forEach((e) => toast.error(e));
    setBulkStatus(""); load();
  };

  const activeCount = (["source", "status", "channelId", "min", "max", "search"] as (keyof Filters)[]).filter((k) => f[k] !== "").length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const dayMax = Math.max(0, ...daily.map((d) => d.revenue));

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Toplam Kâr (eşleşen)" value={stats.profit} tone={stats.profit < 0 ? "bad" : "good"} muted={stats.profit === 0} />
        <Stat label="Toplam Ciro" value={stats.revenue} />
        <div className="rounded-lg border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Sipariş Sayısı</div>
          <div className="text-2xl font-bold tabular-nums">{stats.count.toLocaleString("tr-TR")}</div>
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
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="h-9 pl-8" placeholder="Müşteri / e-posta / sipariş no…" value={f.search} onChange={(e) => set("search", e.target.value)} />
        </div>
        <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-4" /> Filtreler {activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
        </Button>
        {activeCount > 0 && <Button variant="ghost" size="sm" onClick={clearFilters}><X className="size-4" /> Temizle</Button>}
        <Button variant={showChart ? "secondary" : "outline"} size="sm" onClick={() => setShowChart((s) => !s)}><BarChart3 className="size-4" /> Grafikte Gör</Button>
        <Button size="sm" onClick={syncNow} disabled={syncing}>{syncing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Şimdi Senkronla</Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} sipariş</span>
      </div>

      {showChart && (
        <div className="rounded-md border bg-card p-4">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><BarChart3 className="size-4 text-primary" /> Günlük Ciro <span className="text-xs font-normal text-muted-foreground">(iptal/iade hariç)</span></h3>
          {daily.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Seçili aralıkta veri yok.</p>
          ) : (() => {
            const n = daily.length;
            const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
            const y = (v: number) => 100 - (dayMax > 0 ? (v / dayMax) * 92 : 0) - 4;
            const line = daily.map((d, i) => `${x(i).toFixed(2)},${y(d.revenue).toFixed(2)}`).join(" ");
            return (
              <>
                <div className="relative h-40 w-full">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full overflow-visible">
                    <polygon points={`0,100 ${line} 100,100`} fill="var(--primary)" opacity="0.12" />
                    <polyline points={line} fill="none" stroke="var(--primary)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
                    {daily.map((d, i) => (
                      <circle key={d.day} cx={x(i)} cy={y(d.revenue)} r="1.6" fill="var(--primary)" vectorEffect="non-scaling-stroke">
                        <title>{`${new Date(d.day).toLocaleDateString("tr-TR")} · ${fmtMoney(d.revenue)} · ${d.orders} sipariş`}</title>
                      </circle>
                    ))}
                  </svg>
                </div>
                <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                  <span>{new Date(daily[0].day).toLocaleDateString("tr-TR")}</span>
                  <span>Toplam: {fmtMoney(stats.revenue)}</span>
                  <span>{new Date(daily[daily.length - 1].day).toLocaleDateString("tr-TR")}</span>
                </div>
              </>
            );
          })()}
        </div>
      )}

      <Offcanvas open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Sipariş Filtreleri"
        footer={<div className="flex justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={clearFilters} disabled={activeCount === 0}><X className="size-4" /> Temizle</Button>
          <Button size="sm" onClick={() => setFiltersOpen(false)}>Kapat</Button>
        </div>}>
        <div className="grid grid-cols-1 gap-3">
          <Field label="Kaynak"><SearchSelect value={f.source} onChange={(v) => set("source", v)} options={[...new Set(channels.map((c) => c.type))].map((t) => ({ value: t, label: SRC[t] ?? t }))} /></Field>
          <Field label="Durum"><SearchSelect value={f.status} onChange={(v) => set("status", v)} options={STATUS_KEYS.map((s) => ({ value: s, label: STATUS[s].label }))} /></Field>
          <Field label="Kanal"><SearchSelect value={f.channelId} onChange={(v) => set("channelId", v)} options={channels.map((c) => ({ value: c.id, label: `${c.name}${isMp(c.type) ? " (Pazaryeri)" : ""}` }))} /></Field>
          <Field label="Tutar Aralığı">
            <div className="flex items-center gap-2">
              <Input type="number" placeholder="min" value={f.min} onChange={(e) => set("min", e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="number" placeholder="max" value={f.max} onChange={(e) => set("max", e.target.value)} />
            </div>
          </Field>
          <p className="text-xs text-muted-foreground">Tarih aralığı üstteki kartta, arama üstteki kutuda seçilir.</p>
        </div>
      </Offcanvas>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selected.size} sipariş seçili</span>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">Durumu:</span>
          <select className="h-8 rounded-md border border-input bg-transparent px-2 text-sm" value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)}>
            <option value="">Seçin…</option>
            {WOO_STATUS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select>
          <Button size="sm" disabled={!bulkStatus || applying} onClick={applyBulk}>{applying ? <Loader2 className="size-4 animate-spin" /> : null} Uygula</Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}><X className="size-4" /> Seçimi bırak</Button>
          <span className="ml-auto text-xs text-muted-foreground">Yalnız WooCommerce siparişleri toplu yönetilebilir.</span>
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-9 px-3 py-1.5">
                <input type="checkbox" className="size-4 accent-primary align-middle" checked={allWooSelected} disabled={wooIds.length === 0} onChange={toggleAll} title="Woo siparişlerini seç" />
              </th>
              <th className="px-3 py-1.5 font-medium">Kanal</th>
              <th className="px-3 py-1.5 font-medium">Sipariş</th>
              <Th k="customer" sort={sort} onSort={toggleSort}>Müşteri</Th>
              <Th k="status" sort={sort} onSort={toggleSort}>Durum</Th>
              <Th k="total" sort={sort} onSort={toggleSort} align="right">Tutar</Th>
              <Th k="profit" sort={sort} onSort={toggleSort} align="right">Kâr</Th>
              <Th k="date" sort={sort} onSort={toggleSort}>Tarih</Th>
              <th className="px-3 py-1.5 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">Sipariş bulunamadı. &quot;Şimdi Senkronla&quot; ile kanallardan çekin.</td></tr>}
            {rows.map((o) => {
              const st = STATUS[o.normalizedStatus];
              const ch = o.channelId ? chMap.get(o.channelId) : undefined;
              const mp = isMp(o.source);
              const woo = o.source === "woocommerce";
              const profit = o.profitTotal != null ? parseFloat(o.profitTotal) : null;
              return (
                <tr key={o.id} className={`border-t ${selected.has(o.id) ? "bg-primary/5" : ""}`}>
                  <td className="px-3 py-1.5">
                    {woo && <input type="checkbox" className="size-4 accent-primary align-middle" checked={selected.has(o.id)} onChange={() => toggleOne(o.id)} />}
                  </td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-1.5">
                      {mp && o.channelId ? <Link href={`/marketplaces/${o.channelId}`} className="hover:underline">{ch?.name ?? SRC[o.source]}</Link> : (ch?.name ?? SRC[o.source])}
                      <Badge variant={mp ? "secondary" : "outline"}>{SRC[o.source] ?? o.source}</Badge>
                    </div>
                  </td>
                  <td className="px-3 py-1.5">
                    {o.readOnly || o.source !== "woocommerce"
                      ? <button type="button" onClick={() => openDetail(o.id)} className="font-medium text-primary hover:underline">#{o.orderNumber ?? o.externalOrderNo}</button>
                      : <Link href={`/channels/${o.channelId}/orders/${o.externalOrderNo}`} className="font-medium text-primary hover:underline">#{o.orderNumber ?? o.externalOrderNo}</Link>}
                  </td>
                  <td className="px-3 py-1.5">
                    <div>{o.customerName || "—"}</div>
                    {o.customerEmail && <div className="text-xs text-muted-foreground">{o.customerEmail}</div>}
                  </td>
                  <td className="px-3 py-1.5"><Badge variant={st.variant}>{st.label}</Badge></td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(o.totalAmount, o.currency)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {profit == null ? <span className="text-muted-foreground">—</span>
                      : <span className={`font-medium ${profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{profit > 0 ? "+" : ""}{fmtMoney(profit)}</span>}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">{fmtDate(o.orderDate)}</td>
                  <td className="px-3 py-1.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="icon" className="size-8" title="Detay" onClick={() => openDetail(o.id)}><Eye className="size-4" /></Button>
                      {mp && <Button variant="ghost" size="sm" onClick={() => sendToShop(o)}><Store className="size-4" /> Dükkâna Gönder</Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Sayfa {page + 1}/{pageCount} · {total.toLocaleString("tr-TR")} sipariş</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}><ChevronLeft className="size-4" /> Önceki</Button>
            <Button variant="outline" size="sm" disabled={page + 1 >= pageCount} onClick={() => setPage((p) => p + 1)}>Sonraki <ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}

      <SendToShopModal order={sendOrder} onClose={() => setSendOrder(null)} />
      <OrderDetailModal detail={detail} loading={detailLoading} chMap={chMap} onClose={() => setDetail(null)} />
    </div>
  );
}

function Stat({ label, value, tone, muted }: { label: string; value: number; tone?: "good" | "bad"; muted?: boolean }) {
  const cls = muted ? "text-muted-foreground" : tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-600" : "";
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${cls}`}>{tone && !muted && value > 0 ? "+" : ""}{fmtMoney(value)}</div>
    </div>
  );
}

function OrderDetailModal({ detail, loading, chMap, onClose }: { detail: OrderPoolDetailRow | null; loading: boolean; chMap: Map<string, Channel>; onClose: () => void }) {
  const open = loading || !!detail;
  return (
    <Modal open={open} onClose={onClose} title={detail ? `Sipariş #${detail.orderNumber ?? detail.externalOrderNo}` : "Sipariş"} className="max-w-2xl">
      {loading || !detail ? (
        <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <Info label="Kanal" value={`${(detail.channelId && chMap.get(detail.channelId)?.name) || SRC[detail.source]}`} />
            <Info label="Kaynak" value={SRC[detail.source] ?? detail.source} />
            <Info label="Durum" value={STATUS[detail.normalizedStatus].label} />
            <Info label="Müşteri" value={detail.customerName ?? "—"} />
            <Info label="E-posta" value={detail.customerEmail ?? "—"} />
            <Info label="Telefon" value={detail.customerPhone ?? "—"} />
            <Info label="Tarih" value={fmtDate(detail.orderDate)} />
            <Info label="Tutar" value={fmtMoney(detail.totalAmount, detail.currency)} />
            <Info label="Kâr" value={detail.profitTotal != null ? fmtMoney(detail.profitTotal) : "—"} />
            {detail.cargoProvider && <Info label="Kargo" value={detail.cargoProvider} />}
            {detail.cargoTrackingNumber && <Info label="Takip No" value={detail.cargoTrackingNumber} />}
          </div>
          {detail.shippingAddress && <div className="rounded-md border bg-muted/30 p-2.5 text-sm"><span className="text-xs text-muted-foreground">Teslimat: </span>{detail.shippingAddress}</div>}
          <div className="overflow-hidden rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-1.5 font-medium">Ürün</th><th className="px-3 py-1.5 font-medium">SKU/Barkod</th><th className="px-3 py-1.5 text-right font-medium">Adet</th><th className="px-3 py-1.5 text-right font-medium">Birim</th><th className="px-3 py-1.5 text-right font-medium">Kâr</th></tr>
              </thead>
              <tbody>
                {detail.items.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Kalem yok.</td></tr>}
                {detail.items.map((it) => (
                  <tr key={it.id} className="border-t">
                    <td className="px-3 py-1.5">{it.productName ?? "—"}</td>
                    <td className="px-3 py-1.5 text-xs text-muted-foreground">{it.sku || it.barcode || "—"}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{it.quantity}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(it.unitPrice, detail.currency)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{it.lineProfit != null ? fmtMoney(it.lineProfit) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {detail.source !== "woocommerce" && <p className="text-xs text-muted-foreground">Pazaryeri siparişleri havuzda salt-okunur görüntülenir; durum/kargo yönetimi bir sonraki fazda.</p>}
        </div>
      )}
    </Modal>
  );
}
function Info({ label, value }: { label: string; value: string }) {
  return <div><div className="text-xs text-muted-foreground">{label}</div><div className="font-medium">{value}</div></div>;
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
