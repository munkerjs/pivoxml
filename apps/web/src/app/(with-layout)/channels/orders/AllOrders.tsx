"use client";
// Sipariş Havuzu (DB-tabanlı): worker'ın tüm kanallardan senkronladığı siparişler tek listede.
// Sunucu-sayfalı + filtreli + özet/kâr kartları + grafik + tekil detay + "Dükkâna Gönder".
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChannelIdentity } from "@/components/channels/ChannelIdentity";
import { toast } from "sonner";
import { Percent, ArrowDownRight, ArrowUpRight, Loader2, RefreshCw, X, SlidersHorizontal, ChevronLeft, ChevronRight, BarChart3, Store, ChevronsUpDown, ChevronUp, ChevronDown, Eye, Search, ExternalLink, Maximize2, Truck, Printer, Settings } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { Modal } from "@/components/ui/Modal";
import type { OrderPoolRow, OrderPoolDetailRow, OrderSourceKind, OrderStatusKind, OrderDailyPoint } from "@velocity/db";
import { confirmDialog } from "@/lib/confirm";
import { shipDeadlineState, shipDeadlineText } from "@/lib/orders/shipDeadline";
import { SendToShopModal, type SendOrderInfo } from "./SendToShopModal";
import { orderPrintInfoAction, type PrintInfo } from "../../msc/[id]/printFileActions";
import { PrintFileRow, ModelPageLink } from "../../msc/[id]/PrintFileButtons";
import { fetchOrderProductSiteState } from "../[id]/actions";
import { listOrdersAction, orderStatsAction, orderDailyAction, getOrderAction, syncOrdersNowAction, setWooOrdersStatusAction, mpSettableStatusesAction, setMpOrderStatusAction, listShippingCarriersAction, shipOrderAction, listOrderShipmentsAction, saveOrdersViewAction, trendyolOrderDetailAction, tyInvoiceLinkAction, tyInvoiceFileAction, tySplitPackageAction, type OrderGridFilters, type TyPackageDetail } from "./orderPoolActions";

// Havuzdan yönetilebilen Woo hedef durumları (Faz 2). Pazaryeri yönetimi henüz panelinden.
const WOO_STATUS_OPTIONS: { v: string; label: string }[] = [
  { v: "processing", label: "Hazırlanıyor" }, { v: "completed", label: "Tamamlandı" },
  { v: "on-hold", label: "Beklemede" }, { v: "pending", label: "Ödeme bekliyor" },
  { v: "cancelled", label: "İptal" }, { v: "refunded", label: "İade" },
];

interface Channel { id: string; name: string; type: string; logoUrl?: string | null; storeUrl?: string }

const SRC: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const isMp = (s: string) => s === "trendyol" || s === "hepsiburada" || s === "n11";

/** Menşe (trafik kaynağı) etiketi — WooCommerce Order Attribution meta'sından (source_type/utm_source/utm_medium). */
function originLabel(o: OrderPoolRow): string | null {
  const st = (o.attrSourceType ?? "").toLowerCase();
  const rawSrc = o.attrSource ?? "";
  const med = (o.attrMedium ?? "").toLowerCase();
  if (!st && !rawSrc && !med) return null; // attribution yok (pazaryeri vb.)
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const src = rawSrc && rawSrc !== "(direct)" && rawSrc !== "(none)" ? cap(rawSrc) : "";
  if (st === "typein" || rawSrc === "(direct)") return "Doğrudan";
  if (st === "admin" || st === "web_admin") return "Panel";
  if (st === "mobile_app") return "Mobil Uygulama";
  if (med === "cpc" || med === "ppc" || med === "paid") return `${src || "Reklam"} · CPC`;
  if (st === "organic") return `${src || "Arama"} · Organik`;
  if (st === "referral") return src ? `Referans: ${src}` : "Referans";
  if (med === "email") return "E-posta";
  return [src, med && med !== "(none)" ? cap(med) : ""].filter(Boolean).join(" · ") || null;
}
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

// Grafik metrikleri: her biri günlük noktadan bir değer + renk üretir.
type MetricKey = "revenue" | "profit" | "orders" | "delivered" | "cancelled" | "shipped" | "returned";
const METRICS: { key: MetricKey; label: string; money?: boolean; color: string; val: (d: OrderDailyPoint) => number }[] = [
  { key: "revenue", label: "Ciro", money: true, color: "var(--primary)", val: (d) => d.revenue },
  { key: "profit", label: "Kâr", money: true, color: "#10b981", val: (d) => d.profit },
  { key: "orders", label: "Sipariş", color: "var(--primary)", val: (d) => d.orders },
  { key: "delivered", label: "Tamamlanan", color: "#10b981", val: (d) => d.delivered },
  { key: "shipped", label: "Kargoda", color: "#0ea5e9", val: (d) => d.shipped },
  { key: "cancelled", label: "İptal", color: "#ef4444", val: (d) => d.cancelled },
  { key: "returned", label: "İade", color: "#f59e0b", val: (d) => d.returned },
];
const fmtDate = (d: Date | null) => (d ? new Date(d).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" }) : "—");
const fmtMoney = (v: number | string | null, cur = "TRY") => `${cur === "TRY" ? "₺" : cur + " "}${(typeof v === "string" ? parseFloat(v || "0") : v ?? 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Preset = "today" | "yesterday" | "7" | "30" | "month";
type RangePreset = Preset | "custom";
const PRESETS: [Preset, string][] = [["today", "Bugün"], ["yesterday", "Dün"], ["7", "7 Gün"], ["30", "30 Gün"], ["month", "Bu Ay"]];
/** Kıyas dönemi: aynı uzunlukta bir önceki dönem (Bugün → Dün, 7 gün → önceki 7 gün); "Bu Ay" → geçen ayın aynı günlerine kadar. */
function previousRange(from: string, to: string, preset: RangePreset): { from: string; to: string; label: string; short: string } | null {
  if (!from || !to) return null;
  const d = (s: string) => new Date(s + "T12:00:00");
  const a = d(from), b = d(to);
  if (preset === "month") {
    const pf = new Date(a.getFullYear(), a.getMonth() - 1, 1, 12);
    const lastDay = new Date(a.getFullYear(), a.getMonth(), 0, 12).getDate();
    const pt = new Date(a.getFullYear(), a.getMonth() - 1, Math.min(b.getDate(), lastDay), 12);
    return { from: isoDay(pf), to: isoDay(pt), label: "geçen aya göre", short: "Geçen ay" };
  }
  const n = Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
  const pt = new Date(a); pt.setDate(pt.getDate() - 1);
  const pf = new Date(pt); pf.setDate(pf.getDate() - (n - 1));
  const label = preset === "today" ? "düne göre" : preset === "yesterday" ? "önceki güne göre" : n > 1 ? `önceki ${n} güne göre` : "önceki güne göre";
  const short = preset === "today" ? "Dün" : n > 1 ? `Önceki ${n} gün` : "Önceki gün";
  return { from: isoDay(pf), to: isoDay(pt), label, short };
}
function presetRange(p: Preset): { from: string; to: string } {
  const today = new Date(); const from = new Date();
  if (p === "today") return { from: isoDay(today), to: isoDay(today) };
  if (p === "yesterday") { from.setDate(from.getDate() - 1); return { from: isoDay(from), to: isoDay(from) }; }
  if (p === "7") from.setDate(from.getDate() - 6); else if (p === "30") from.setDate(from.getDate() - 29); else from.setDate(1);
  return { from: isoDay(from), to: isoDay(today) };
}
type SortKey = "customer" | "status" | "total" | "profit" | "date";
const PAGE_SIZE = 25;

interface Filters {
  source: string; status: string; channelId: string; min: string; max: string; from: string; to: string; search: string;
  customer: string; email: string; phone: string; taxId: string; orderNo: string; origin: string; onlyProfit: boolean; poolProfit: boolean; ship: string;
}
// poolProfit varsayılan AÇIK: bekleme havuzu eşleşmeleri de kâra sayılır.
const EMPTY: Filters = { source: "", status: "", channelId: "", min: "", max: "", from: "", to: "", search: "", customer: "", email: "", phone: "", taxId: "", orderNo: "", origin: "", onlyProfit: false, poolProfit: true, ship: "" };

export function AllOrders({ channels, portalEnabled = false, hiddenSources: initialHidden = [], lockedChannelId }: {
  channels: Channel[]; portalEnabled?: boolean; hiddenSources?: string[];
  /** Pazaryeri/site detayına gömülü kullanım: yalnız bu kanalın siparişleri (Kanal/Kaynak süzgeci ve Ayarlar gizli). */
  lockedChannelId?: string;
}) {
  const locked = !!lockedChannelId;
  const [hidden, setHidden] = useState<string[]>(locked ? [] : initialHidden);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const sourceKinds = useMemo(() => [...new Set([...channels.map((c) => c.type), ...(portalEnabled ? ["shop"] : [])])], [channels, portalEnabled]);
  const channelColors = useMemo(() => new Map([...channels].sort((a,b) => a.id.localeCompare(b.id)).map((c,i) => [c.id, i])), [channels]);
  const chMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const [rows, setRows] = useState<OrderPoolRow[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({ count: 0, revenue: 0, cost: 0, profit: 0, maxOrder: 0, freeShipCost: 0, freeShipCostProfit: 0, posCommissionProfit: 0 });
  const [prevStats, setPrevStats] = useState<{ count: number; revenue: number; profit: number; freeShipCostProfit: number; posCommissionProfit: number } | null>(null);
  // "Kargo Fiyatlarını Düş": yalnız GÖSTERİM — ücretsiz kargo siparişlerinde sitenin kargo ücreti tutar/kârdan düşülür.
  // Tercih çerezde (1 yıl) kalır; ilk render'da kapalı başlar, çerez mount'ta okunur (hydration uyumu).
  const [deductShip, setDeductShip] = useState(false);
  // "Komisyonu Düş": site siparişlerinde tek çekim POS komisyonu (Site > Ayarlar %) kârdan düşülür — yalnız gösterim, çerezde.
  const [deductPos, setDeductPos] = useState(false);
  useEffect(() => {
    setDeductShip(/(?:^|;\s*)orders-deduct-ship=1(?:;|$)/.test(document.cookie));
    setDeductPos(/(?:^|;\s*)orders-deduct-pos=1(?:;|$)/.test(document.cookie));
  }, []);
  const toggleCookie = (name: string, set: React.Dispatch<React.SetStateAction<boolean>>) => set((v) => {
    const next = !v;
    document.cookie = `${name}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
    return next;
  });
  const toggleDeductShip = () => toggleCookie("orders-deduct-ship", setDeductShip);
  const toggleDeductPos = () => toggleCookie("orders-deduct-pos", setDeductPos);
  const cut = (s: { freeShipCostProfit: number; posCommissionProfit: number }) => (deductShip ? s.freeShipCostProfit : 0) + (deductPos ? s.posCommissionProfit : 0);
  const netProfit = stats.profit - cut(stats);
  const prevNetProfit = prevStats ? prevStats.profit - cut(prevStats) : undefined;
  const [daily, setDaily] = useState<OrderDailyPoint[]>([]);
  const [chartMetric, setChartMetric] = useState<MetricKey>("revenue");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  // Varsayılan "Bugün": günün siparişleri, cirosu ve kârı ilk bakışta.
  const [f, setF] = useState<Filters>(() => ({ ...EMPTY, ...presetRange("today"), channelId: lockedChannelId ?? "" }));
  const [rangePreset, setRangePreset] = useState<RangePreset>("today");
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
  const applyPreset = (p: Preset) => { setF((prev) => ({ ...prev, ...presetRange(p) })); setRangePreset(p); setPage(0); };
  const setDate = (k: "from" | "to", v: string) => { set(k, v); setRangePreset("custom"); };
  const clearFilters = () => { setF((p) => ({ ...EMPTY, from: p.from, to: p.to, channelId: lockedChannelId ?? "" })); setPage(0); };

  const gridFilters: OrderGridFilters = useMemo(() => ({
    source: (f.source || undefined) as OrderSourceKind | undefined,
    normalizedStatus: (f.status || undefined) as OrderStatusKind | undefined,
    channelId: f.channelId || undefined,
    from: f.from || undefined, to: f.to || undefined,
    minAmount: f.min || undefined, maxAmount: f.max || undefined,
    customerName: f.customer || undefined, customerEmail: f.email || undefined,
    customerPhone: f.phone || undefined, customerTaxId: f.taxId || undefined,
    orderNumber: f.orderNo || undefined, onlyProfit: f.onlyProfit || undefined,
    excludePoolProfit: f.poolProfit ? undefined : true, origin: f.origin || undefined,
    excludeSources: hidden.length ? (hidden as OrderSourceKind[]) : undefined,
    shipDeadline: (f.ship || undefined) as OrderGridFilters["shipDeadline"],
  }), [f.ship, f.source, f.status, f.channelId, f.from, f.to, f.min, f.max, f.customer, f.email, f.phone, f.taxId, f.orderNo, f.origin, f.onlyProfit, f.poolProfit, hidden]);

  const load = useCallback(async () => {
    setLoading(true);
    const q = { pageIndex: page, pageSize: PAGE_SIZE, sorting: [{ id: sort.key, desc: sort.desc }], globalFilter: f.search };
    const prev = previousRange(f.from, f.to, rangePreset);
    const [list, st, dy, pst] = await Promise.all([
      listOrdersAction(q, gridFilters),
      orderStatsAction(gridFilters, f.search),
      showChart ? orderDailyAction(gridFilters, f.search) : Promise.resolve([]),
      prev ? orderStatsAction({ ...gridFilters, from: prev.from, to: prev.to }, f.search) : Promise.resolve(null),
    ]);
    setRows(list.rows); setTotal(list.total); setStats(st); setPrevStats(pst); if (showChart) setDaily(dy);
    setSelected(new Set());
    setLoading(false);
  }, [page, sort, f.search, gridFilters, showChart, f.from, f.to, rangePreset]);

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
  }
  // Başka ekrandan derin bağlantı (ör. ürün detayı > Siparişler): /channels/orders?order=<id> → detay doğrudan açılır.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("order");
    if (id && /^[0-9a-f-]{36}$/i.test(id)) void openDetail(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
;
  const sendToShop = async (o: OrderPoolRow) => {
    const d = await getOrderAction(o.id);
    if (!d || !d.items.length) { toast.error("Sipariş kalemleri bulunamadı"); return; }
    setSendOrder({
      number: o.orderNumber ?? o.externalOrderNo, customer: o.customerName ?? "—", channelId: o.channelId ?? "",
      lines: d.items.map((it) => ({ productName: it.productName ?? "—", barcode: it.barcode, sku: it.sku, quantity: it.quantity, price: parseFloat(it.unitPrice ?? "0") || 0 })),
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

  const activeCount = (["source", "status", ...(locked ? [] : ["channelId"]), "min", "max", "customer", "email", "phone", "taxId", "orderNo", "origin", "onlyProfit", "ship"] as (keyof Filters)[]).filter((k) => !!f[k]).length + (f.poolProfit ? 0 : 1);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const cmp = previousRange(f.from, f.to, rangePreset);

  return (
    <div className="space-y-3">
      {/* Tarih aralığı: tek satır (dar ekranda yatay kayar) + kıyas dönemi */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2">
        <span className="text-xs font-medium text-muted-foreground">Tarih aralığı</span>
        <div className="flex max-w-full overflow-x-auto rounded-md border p-0.5 [scrollbar-width:none]" role="radiogroup" aria-label="Hazır tarih aralıkları">
          {PRESETS.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={rangePreset === k} onClick={() => applyPreset(k)}
              className={`shrink-0 whitespace-nowrap rounded px-2.5 py-1 text-xs ${rangePreset === k ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Input type="date" value={f.from} onChange={(e) => setDate("from", e.target.value)} className="h-8 w-[8.5rem] px-2 text-xs" aria-label="Başlangıç" />
          <span className="text-muted-foreground">–</span>
          <Input type="date" value={f.to} onChange={(e) => setDate("to", e.target.value)} className="h-8 w-[8.5rem] px-2 text-xs" aria-label="Bitiş" />
        </div>
        {cmp && <span className="text-[11px] text-muted-foreground sm:ml-auto">Kıyas: {fmtRange(cmp.from, cmp.to)}</span>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={deductShip && deductPos ? "Net Kâr (kargo + komisyon düşülmüş)" : deductShip ? "Net Kâr (kargo düşülmüş)" : deductPos ? "Net Kâr (komisyon düşülmüş)" : "Net Kâr"} value={fmtMoney(netProfit)} tone={netProfit < 0 ? "bad" : undefined}
          cur={netProfit} prev={prevNetProfit} cmpLabel={cmp?.short} prevText={prevNetProfit != null ? fmtMoney(prevNetProfit) : undefined} />
        <Stat label="Ciro" value={fmtMoney(stats.revenue)} cur={stats.revenue} prev={prevStats?.revenue} cmpLabel={cmp?.short} prevText={prevStats ? fmtMoney(prevStats.revenue) : undefined} />
        <Stat label="Sipariş Sayısı" value={stats.count.toLocaleString("tr-TR")} cur={stats.count} prev={prevStats?.count} cmpLabel={cmp?.short} prevText={prevStats ? prevStats.count.toLocaleString("tr-TR") : undefined} />
        <Stat label="Kâr Marjı" value={stats.revenue > 0 ? `%${((netProfit / stats.revenue) * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}` : "—"}
          tone={netProfit < 0 ? "bad" : undefined}
          points={stats.revenue > 0 && prevStats && prevNetProfit != null && prevStats.revenue > 0 ? (netProfit / stats.revenue - prevNetProfit / prevStats.revenue) * 100 : undefined}
          cmpLabel={cmp?.short} prevText={prevStats && prevNetProfit != null && prevStats.revenue > 0 ? `%${((prevNetProfit / prevStats.revenue) * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}` : undefined} />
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
        <Button variant={deductShip ? "secondary" : "outline"} size="sm" onClick={toggleDeductShip} aria-pressed={deductShip}
          title="Yalnız gösterim: Ücretsiz Kargo siparişlerinde sitenin kargo ücreti tutar ve kârdan düşülür (siparişler değişmez).">
          <Truck className="size-4" /> Kargo Fiyatlarını Düş{deductShip && <span className="ml-0.5 rounded bg-emerald-600 px-1 text-[10px] font-semibold text-white">AÇIK</span>}
        </Button>
        <Button variant={deductPos ? "secondary" : "outline"} size="sm" onClick={toggleDeductPos} aria-pressed={deductPos}
          title="Yalnız gösterim: site siparişlerinde sitenin tek çekim POS komisyonu (Site > Ayarlar, %) kârdan düşülür (siparişler değişmez).">
          <Percent className="size-4" /> Komisyonu Düş{deductPos && <span className="ml-0.5 rounded bg-emerald-600 px-1 text-[10px] font-semibold text-white">AÇIK</span>}
        </Button>
        {!locked && <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)} title="Varsayılan olarak hangi kaynakların siparişleri görünsün">
          <Settings className="size-4" /> Ayarlar
        </Button>}
        <Button size="sm" onClick={syncNow} disabled={syncing}>{syncing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Şimdi Senkronla</Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} sipariş</span>
      </div>

      {!locked && hidden.length > 0 && !f.source && !f.channelId && (
        <p className="text-xs text-muted-foreground">
          Gizli kaynaklar: {hidden.map((s) => SRC[s] ?? s).join(", ")} — bu siparişler listede ve özetlerde yok. Görmek için Filtreler &gt; Kaynak&apos;tan seçin ya da{" "}
          <button type="button" className="text-primary hover:underline" onClick={() => setSettingsOpen(true)}>Ayarlar</button>&apos;ı değiştirin.
        </p>
      )}
      <OrdersSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} kinds={sourceKinds} hidden={hidden}
        onSaved={(h) => { setHidden(h); setPage(0); }} />

      {showChart && <OrdersChart daily={daily} metric={chartMetric} onMetric={setChartMetric} />}

      <Offcanvas open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Sipariş Filtreleri"
        footer={<div className="flex justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={clearFilters} disabled={activeCount === 0}><X className="size-4" /> Temizle</Button>
          <Button size="sm" onClick={() => setFiltersOpen(false)}>Kapat</Button>
        </div>}>
        <div className="grid grid-cols-1 gap-3">
          <div className="grid grid-cols-2 gap-3">
            {!locked && <Field label="Kaynak"><SearchSelect value={f.source} onChange={(v) => set("source", v)} options={[...new Set(channels.map((c) => c.type))].map((t) => ({ value: t, label: SRC[t] ?? t }))} /></Field>}
            <Field label="Menşe (trafik kaynağı)"><Input value={f.origin} onChange={(e) => set("origin", e.target.value)} placeholder="google, cpc, organic, doğrudan…" /></Field>
            <Field label="Durum"><SearchSelect value={f.status} onChange={(v) => set("status", v)} options={STATUS_KEYS.map((s) => ({ value: s, label: STATUS[s].label }))} /></Field>
            <Field label="Kargo süresi (pazaryeri)"><SearchSelect value={f.ship} onChange={(v) => set("ship", v)} options={[{ value: "risk", label: "Doluyor ya da geçti" }, { value: "late", label: "Süresi geçti" }]} /></Field>
          </div>
          {!locked && <Field label="Kanal (Site / Pazaryeri)"><SearchSelect value={f.channelId} onChange={(v) => set("channelId", v)} options={channels.map((c) => ({ value: c.id, label: `${c.name}${isMp(c.type) ? " (Pazaryeri)" : ""}` }))} /></Field>}

          <div className="border-t pt-3"><p className="mb-2 text-xs font-medium text-muted-foreground">Müşteri Bilgileri</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Müşteri Adı"><Input value={f.customer} onChange={(e) => set("customer", e.target.value)} placeholder="ad soyad" /></Field>
              <Field label="Sipariş No"><Input value={f.orderNo} onChange={(e) => set("orderNo", e.target.value)} placeholder="#" /></Field>
              <Field label="E-Posta"><Input value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="ornek@mail.com" /></Field>
              <Field label="Telefon"><Input value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="05xx…" /></Field>
              <Field label="Vergi / TCKN"><Input value={f.taxId} onChange={(e) => set("taxId", e.target.value)} placeholder="TCKN/VKN" /></Field>
            </div>
          </div>

          <div className="border-t pt-3">
            <RangeSlider label="Sipariş Tutarı (₺)" max={Math.max(1000, Math.ceil(stats.maxOrder))}
              min={f.min ? Number(f.min) : 0} maxV={f.max ? Number(f.max) : Math.max(1000, Math.ceil(stats.maxOrder))}
              onChange={(lo, hi) => { set("min", lo > 0 ? String(lo) : ""); set("max", hi < Math.max(1000, Math.ceil(stats.maxOrder)) ? String(hi) : ""); }} />
          </div>

          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">Kâr Hesabı</p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={f.poolProfit} onChange={(e) => set("poolProfit", e.target.checked)} />
              <span>Bekleme havuzu eşleşmelerini de kâra say
                <span className="block text-xs text-muted-foreground">Kapatırsan yalnız satış kartı (MSC) eşleşmeleri kâra girer.</span>
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={f.onlyProfit} onChange={(e) => set("onlyProfit", e.target.checked)} />
              Yalnız kârı hesaplanmış siparişler
            </label>
          </div>
          <p className="text-xs text-muted-foreground">Tarih aralığı üstteki kartta, hızlı arama üstteki kutuda.</p>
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
              <th className="px-3 py-1.5 font-medium">Menşe</th>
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
            {loading && rows.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-muted-foreground">Sipariş bulunamadı. &quot;Şimdi Senkronla&quot; ile kanallardan çekin.</td></tr>}
            {rows.map((o) => {
              const st = STATUS[o.normalizedStatus];
              const ch = o.channelId ? chMap.get(o.channelId) : undefined;
              const mp = isMp(o.source);
              const woo = o.source === "woocommerce";
              const shipCut = deductShip && o.freeShipping && o.freeShippingCost != null ? parseFloat(o.freeShippingCost) || 0 : 0;
              const posCut = deductPos && o.posCommission != null ? parseFloat(o.posCommission) || 0 : 0;
              const profit = o.profitTotal != null ? parseFloat(o.profitTotal) - shipCut - posCut : null;
              return (
                <tr key={o.id} className={`border-t ${selected.has(o.id) ? "bg-primary/5" : ""}`}>
                  <td className="px-3 py-1.5">
                    {woo && <input type="checkbox" className="size-4 accent-primary align-middle" checked={selected.has(o.id)} onChange={() => toggleOne(o.id)} />}
                  </td>
                  <td className="px-3 py-1.5">
                    {o.channelId ? <Link href={`${mp ? "/marketplaces" : "/channels"}/${o.channelId}`} className="inline-flex rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                      <ChannelIdentity id={o.channelId} name={ch?.name ?? SRC[o.source] ?? o.source} type={o.source} logoUrl={ch?.logoUrl} colorIndex={channelColors.get(o.channelId)} />
                    </Link> : <ChannelIdentity id={o.source} name={SRC[o.source] ?? o.source} type={o.source} />}
                  </td>
                  <td className="px-3 py-1.5">
                    {(() => { const lbl = originLabel(o); return lbl ? <span className="text-xs">{lbl}</span> : <span className="text-muted-foreground">—</span>; })()}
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
                  <td className="px-3 py-1.5"><Badge variant={st.variant}>{st.label}</Badge>{o.printed && <Badge variant="outline" className="ml-1 gap-1 border-violet-300 text-violet-700 dark:text-violet-300" title="Siparişte 3D baskı ile üretilecek ürün var"><Printer className="size-3" /> Baskılı</Badge>}<ShipDeadlineBadge shipBy={o.shipBy} status={o.normalizedStatus} /></td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {shipCut > 0
                      ? <div title={`Gösterimde kargo düşüldü: ${fmtMoney(o.totalAmount, o.currency)} − ${fmtMoney(shipCut, o.currency)}`}>{fmtMoney((parseFloat(o.totalAmount ?? "0") || 0) - shipCut, o.currency)}</div>
                      : <div>{fmtMoney(o.totalAmount, o.currency)}</div>}
                    {o.freeShipping && (
                      <Badge variant="outline" className="mt-0.5 gap-1 border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[10px] font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                        title={o.freeShipping === "item" ? "Siparişte ücretsiz kargolu ürün var — kargo ücretsiz" : "Sitenin ücretsiz kargo barajı aşıldı — kargo ücretsiz"}>
                        <Truck className="size-3" /> Ücretsiz Kargo
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {(() => {
                      const pool = o.profitSource === "pool";
                      if (profit == null || (!f.poolProfit && pool)) return <span className="text-muted-foreground">—</span>;
                      return (
                        <span className="inline-flex items-center gap-1">
                          {pool && <Badge variant="outline" className="px-1 py-0 text-[10px]" title="Maliyet bekleme havuzundan eşleşti">havuz</Badge>}
                          <span className={`font-medium ${profit < 0 ? "text-destructive" : "text-emerald-600"}`}
                            title={shipCut || posCut ? [shipCut ? `Kargo −${fmtMoney(shipCut)}` : "", posCut ? `POS komisyonu −${fmtMoney(posCut)}` : ""].filter(Boolean).join(" · ") : undefined}>{profit > 0 ? "+" : ""}{fmtMoney(profit)}</span>
                        </span>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-1.5 text-muted-foreground">{fmtDate(o.orderDate)}</td>
                  <td className="px-3 py-1.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="icon" className="size-8" title="Detay" onClick={() => openDetail(o.id)}><Eye className="size-4" /></Button>
                      {portalEnabled && o.shopMatch && (
                        <Button variant="ghost" size="sm" onClick={() => sendToShop(o)}
                          title="Bu siparişi, ürünü elinde bulunduran anlaşmalı dükkâna hazırlayıp kargolaması için ilet (barkod/SKU eşleşmesi)">
                          <Store className="size-4" /> Dükkâna Gönder
                        </Button>
                      )}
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
      <OrderDetailModal detail={detail} loading={detailLoading} chMap={chMap} onClose={() => setDetail(null)} onChanged={() => { setDetail(null); load(); }} />
    </div>
  );
}

// Modern günlük seri grafiği: metrik seçici + gradyan alan + gerçek daireli noktalar (HTML → ellips bozulması yok).
function OrdersChart({ daily, metric, onMetric }: { daily: OrderDailyPoint[]; metric: MetricKey; onMetric: (m: MetricKey) => void }) {
  const m = METRICS.find((x) => x.key === metric)!;
  const vals = daily.map(m.val);
  const max = Math.max(1, ...vals);
  const total = vals.reduce((a, b) => a + b, 0);
  const n = daily.length;
  const gid = `og-${metric}`;
  const fmt = (v: number) => (m.money ? fmtMoney(v) : v.toLocaleString("tr-TR"));
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (v: number) => 6 + (1 - v / max) * 82; // %6 üst pay, çizim alanı %82
  const linePts = daily.map((d, i) => `${x(i).toFixed(2)},${y(m.val(d)).toFixed(2)}`).join(" ");

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><BarChart3 className="size-4" style={{ color: m.color }} /> Günlük {m.label}
        </h3>
        <div className="flex flex-wrap gap-1">
          {METRICS.map((opt) => (
            <button key={opt.key} type="button" onClick={() => onMetric(opt.key)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${metric === opt.key ? "text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
              style={metric === opt.key ? { backgroundColor: opt.color } : undefined}>{opt.label}</button>
          ))}
        </div>
      </div>
      {n === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Seçili aralıkta veri yok.</p>
      ) : (
        <>
          <div className="relative h-56 w-full">
            {/* Yatay ızgara + alan + çizgi (yatay/dolgu esnemesi sorun değil) */}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={m.color} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={m.color} stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[0, 25, 50, 75, 100].map((gy) => <line key={gy} x1="0" y1={gy} x2="100" y2={gy} stroke="var(--border)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />)}
              <polygon points={`0,100 ${linePts} 100,100`} fill={`url(#${gid})`} />
              <polyline points={linePts} fill="none" stroke={m.color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            {/* Noktalar HTML olarak → daireler bozulmaz; hover'da tooltip */}
            {daily.map((d, i) => (
              <div key={d.day} className="group absolute" style={{ left: `${x(i)}%`, top: `${y(m.val(d))}%`, transform: "translate(-50%,-50%)" }}>
                <div className="size-2.5 rounded-full border-2 border-background shadow-sm transition-transform group-hover:scale-150" style={{ backgroundColor: m.color }} />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                  <div className="font-medium">{fmt(m.val(d))}</div>
                  <div className="text-muted-foreground">{new Date(d.day).toLocaleDateString("tr-TR")} · {d.orders} sipariş</div>
                </div>
              </div>
            ))}
            {/* Y-ekseni üst değeri */}
            <span className="absolute left-1 top-0 text-[10px] text-muted-foreground">{fmt(max)}</span>
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted-foreground">
            <span>{new Date(daily[0].day).toLocaleDateString("tr-TR")}</span>
            <span className="font-medium text-foreground">Toplam: {fmt(total)}</span>
            <span>{new Date(daily[n - 1].day).toLocaleDateString("tr-TR")}</span>
          </div>
        </>
      )}
    </div>
  );
}

const fmtRange = (a: string, b: string) => {
  const o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  const x = new Date(a + "T12:00:00").toLocaleDateString("tr-TR", o), y = new Date(b + "T12:00:00").toLocaleDateString("tr-TR", o);
  return a === b ? x : `${x} – ${y}`;
};
/** Özet kartı: değer + önceki döneme göre ▲/▼ (yüzde ya da marjda puan) + önceki değer. Ciro/kâr = hazırlanan + kargodaki + tamamlanan. */
function Stat({ label, value, tone, cur, prev, points, cmpLabel, prevText }: {
  label: string; value: string; tone?: "bad"; cur?: number; prev?: number; points?: number; cmpLabel?: string; prevText?: string;
}) {
  let delta: { text: string; up: boolean } | null = null;
  if (points != null && Number.isFinite(points) && Math.abs(points) >= 0.05) {
    delta = { text: `${points > 0 ? "+" : "−"}${Math.abs(points).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} puan`, up: points > 0 };
  } else if (cur != null && prev != null) {
    if (prev === 0) { if (cur !== 0) delta = { text: "yeni", up: cur > 0 }; }
    else {
      const pct = ((cur - prev) / Math.abs(prev)) * 100;
      if (Math.abs(pct) >= 0.5) delta = { text: `${pct > 0 ? "+" : "−"}%${Math.abs(pct).toLocaleString("tr-TR", { maximumFractionDigits: pct > -10 && pct < 10 ? 1 : 0 })}`, up: pct > 0 };
      else delta = { text: "değişmedi", up: true };
    }
  }
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className={`text-2xl font-bold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>{value}</span>
        {delta && (
          <span className={`inline-flex items-center gap-0.5 text-sm font-semibold tabular-nums ${delta.text === "değişmedi" ? "text-muted-foreground" : delta.up ? "text-emerald-600" : "text-destructive"}`}
            title={cmpLabel ? `Önceki dönem: ${prevText ?? "—"}` : undefined}>
            {delta.text !== "değişmedi" && (delta.up ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />)}{delta.text}
          </span>
        )}
      </div>
      {cmpLabel && prevText != null && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{cmpLabel}: {prevText}</div>}
    </div>
  );
}

function OrderDetailModal({ detail, loading, chMap, onClose, onChanged }: { detail: OrderPoolDetailRow | null; loading: boolean; chMap: Map<string, Channel>; onClose: () => void; onChanged: () => void }) {
  const open = loading || !!detail;
  const [mpStatuses, setMpStatuses] = React.useState<{ value: string; label: string }[]>([]);
  const [mpTarget, setMpTarget] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const isMpOrder = !!detail && isMp(detail.source);
  // Sevkiyat / kargo
  const [carriers, setCarriers] = React.useState<{ id: string; name: string; providerType: string }[]>([]);
  const [carrierId, setCarrierId] = React.useState("");
  const [shipDesi, setShipDesi] = React.useState("");
  const [shipments, setShipments] = React.useState<{ id: string; trackingNo: string | null; providerType: string }[]>([]);
  const [shipping, setShipping] = React.useState(false);
  // Woo siparişi: kalemdeki ürün sitede hâlâ var mı ("Siteden Kaldırıldı" / "Yayında Değil" etiketi).
  const [siteState, setSiteState] = React.useState<Record<number, "removed" | "unpublished">>({});
  React.useEffect(() => {
    setSiteState({});
    if (!detail || detail.source !== "woocommerce" || !detail.channelId || !detail.sourceLines?.length) return;
    fetchOrderProductSiteState(detail.channelId, detail.sourceLines.map((l) => l.productId)).then(setSiteState).catch(() => {});
  }, [detail]);
  // Baskılı ürün kalemleri: model sayfası + kartın baskı dosyaları (İndir / Bambu Studio'da aç).
  const [printInfo, setPrintInfo] = React.useState<Record<string, PrintInfo>>({});
  React.useEffect(() => {
    setPrintInfo({});
    const ids = (detail?.items ?? []).map((it) => it.mscId).filter((x): x is string => !!x);
    if (!ids.length) return;
    orderPrintInfoAction(ids).then(setPrintInfo).catch(() => {});
  }, [detail]);
  // Kişiselleştirme (eklenti ≥0.77.0, kalem `_vst_pz`): aynı SKU'lu ham kalemlerin değerleri o havuz kalemine.
  const pzFor = React.useMemo(() => {
    const out = new Map<string, NonNullable<OrderPoolDetailRow["sourceLines"][number]["pz"]>[]>();
    for (const it of detail?.items ?? []) {
      const sets = (detail?.sourceLines ?? []).filter((l) => (l.sku ?? "") === (it.sku ?? "") && Array.isArray(l.pz) && l.pz.length).map((l) => l.pz!);
      if (sets.length) out.set(it.id, sets);
    }
    return out;
  }, [detail]);
  // Havuz kalemi ↔ ham Woo kalemi: SKU ile sırayla eşleşir (aynı SKU birden çok satırda olabilir).
  const lineStateFor = React.useMemo(() => {
    const left = [...(detail?.sourceLines ?? [])];
    const out = new Map<string, "removed" | "unpublished">();
    for (const it of detail?.items ?? []) {
      const sku = it.sku ?? "";
      // SKU'lu kalem SKU ile; SKU'suz kalem (silinmiş ürün → Woo id 0, SKU boş) sıradaki SKU'suz ham kalemle eşleşir.
      const i = left.findIndex((l) => l.sku === sku);
      if (i < 0) continue;
      const st = siteState[left[i].productId];
      if (st) out.set(it.id, st);
      left.splice(i, 1);
    }
    return out;
  }, [detail, siteState]);
  const channel = detail?.channelId ? chMap.get(detail.channelId) : undefined;
  const adminUrl = detail?.source === "woocommerce" && channel?.storeUrl ? `${channel.storeUrl.replace(/\/+$/, "")}/wp-admin/post.php?post=${encodeURIComponent(detail.externalOrderNo)}&action=edit` : null;
  React.useEffect(() => {
    setMpStatuses([]); setMpTarget(""); setCarrierId(""); setShipDesi(""); setShipments([]);
    if (detail && isMp(detail.source)) mpSettableStatusesAction(detail.source).then(setMpStatuses).catch(() => {});
    if (detail) {
      listShippingCarriersAction().then(setCarriers).catch(() => {});
      listOrderShipmentsAction(detail.id).then((s) => setShipments(s.map((x) => ({ id: x.id, trackingNo: x.trackingNo, providerType: x.providerType })))).catch(() => {});
    }
  }, [detail]);
  const doShip = async () => {
    if (!detail || !carrierId) return;
    setShipping(true);
    const r = await shipOrderAction(detail.id, carrierId, shipDesi ? parseFloat(shipDesi) : undefined);
    setShipping(false);
    if (!r.ok) { toast.error(r.error ?? "Barkod oluşturulamadı"); return; }
    toast.success(`Gönderi oluşturuldu · Takip: ${r.trackingNo}${detail.source === "woocommerce" ? (r.wooSynced ? " · Woo'ya 'Kargoya Verildi' yazıldı" : " · (Woo'ya yazılamadı — eklenti/bağlantı?)") : ""}`);
    if (r.shipmentId) window.open(`/channels/orders/label/${r.shipmentId}`, "_blank");
    listOrderShipmentsAction(detail.id).then((s) => setShipments(s.map((x) => ({ id: x.id, trackingNo: x.trackingNo, providerType: x.providerType })))).catch(() => {});
    onChanged();
  };
  const applyMpStatus = async () => {
    if (!detail || !mpTarget) return;
    const lbl = mpStatuses.find((s) => s.value === mpTarget)?.label ?? mpTarget;
    if (!(await confirmDialog({ text: `Sipariş #${detail.orderNumber ?? detail.externalOrderNo} durumu "${lbl}" olarak ${SRC[detail.source]} üzerinde güncellensin mi? Bu işlem canlı pazaryerine yazar ve geri alınamaz.`, danger: true, confirmText: "Pazaryerine Yaz" }))) return;
    setSaving(true);
    const r = await setMpOrderStatusAction(detail.id, mpTarget);
    setSaving(false);
    if (!r.ok) { toast.error(r.error ?? "Güncellenemedi"); return; }
    toast.success("Pazaryeri durumu güncellendi"); onChanged();
  };
  const fullPageHref = detail && detail.source === "woocommerce" && !detail.readOnly && detail.channelId ? `/channels/${detail.channelId}/orders/${detail.externalOrderNo}` : null;
  const st = detail ? STATUS[detail.normalizedStatus] : null;
  const commission = detail?.commissionTotal != null ? Number(detail.commissionTotal) : 0;
  const profit = detail?.profitTotal != null ? Number(detail.profitTotal) : null;
  const title = detail ? (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 pr-1">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[15px] font-semibold">Sipariş #{detail.orderNumber ?? detail.externalOrderNo}</span>
        {st && <Badge variant={st.variant}>{st.label}</Badge>}
        <span className="truncate text-xs font-normal text-muted-foreground">{(detail.channelId && chMap.get(detail.channelId)?.name) || SRC[detail.source]}</span>
      </div>
      {/* Eylemler üst çubukta: yer kaplamasın; formlar butonun altında açılan küçük panelde. */}
      <div className="ml-auto flex flex-wrap items-center gap-1.5 font-normal">
        {adminUrl && <Button asChild variant="outline" size="sm"><a href={adminUrl} target="_blank" rel="noopener noreferrer" title="WooCommerce yönetim panelinde aç"><ExternalLink className="size-4" /> Sitede Aç</a></Button>}
        {fullPageHref && <Button asChild variant="outline" size="sm"><Link href={fullPageHref} title="Siparişi tam sayfada aç (ürün işlemleri, kargo, notlar)"><Maximize2 className="size-4" /> Tam Sayfa</Link></Button>}
        <HeaderPopover label="Kargoya Ver" icon={<Truck className="size-4" />} badge={shipments.length || undefined}>
          {carriers.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sevkiyata açık kargo firması yok — Araçlar › Kargolar &gt; Entegrasyon&apos;dan açın.</p>
          ) : (
            <div className="space-y-2">
              <select className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm" value={carrierId} onChange={(e) => setCarrierId(e.target.value)}>
                <option value="">Kargo firması seçin…</option>
                {carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="flex gap-2">
                <input type="number" step="0.1" value={shipDesi} onChange={(e) => setShipDesi(e.target.value)} placeholder="Desi (ops.)" className="h-8 w-24 rounded-md border border-input bg-transparent px-2 text-sm" />
                <Button size="sm" className="flex-1" disabled={!carrierId || shipping} onClick={doShip}>{shipping ? <Loader2 className="size-4 animate-spin" /> : null} Barkod Oluştur</Button>
              </div>
            </div>
          )}
          {shipments.length > 0 && (
            <div className="mt-2 space-y-1 border-t pt-2">
              {shipments.map((s) => (
                <a key={s.id} href={`/channels/orders/label/${s.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs hover:bg-muted">
                  <Printer className="size-3.5" /> Etiket Yazdır {s.trackingNo ? `· ${s.trackingNo}` : ""}
                </a>
              ))}
            </div>
          )}
        </HeaderPopover>
        {isMpOrder && mpStatuses.length > 0 && (
          <HeaderPopover label="Durum Güncelle" icon={<RefreshCw className="size-4" />}>
            <div className="space-y-2">
              <select className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm" value={mpTarget} onChange={(e) => setMpTarget(e.target.value)}>
                <option value="">Yeni durum seçin…</option>
                {mpStatuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <Button size="sm" className="w-full" disabled={!mpTarget || saving} onClick={applyMpStatus}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} {SRC[detail.source]}&apos;a Yaz</Button>
              <p className="text-[11px] text-amber-700 dark:text-amber-500">Canlı pazaryerine yazar; geri alınamaz.</p>
            </div>
          </HeaderPopover>
        )}
      </div>
    </div>
  ) : "Sipariş";

  return (
    <Modal open={open} onClose={onClose} title={title} className="max-w-3xl">
      {loading || !detail ? (
        <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label="Tutar" value={fmtMoney(detail.totalAmount, detail.currency)} />
            <Tile label="Net Kâr" value={profit != null ? fmtMoney(profit) : "—"} tone={profit == null ? undefined : profit < 0 ? "bad" : "good"} />
            <Tile label="Komisyon" value={commission > 0 ? `− ${fmtMoney(commission)}` : "—"} />
            <Tile label="Tarih" value={fmtDate(detail.orderDate)} />
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1 rounded-lg border p-3 text-sm">
              <div className="text-xs font-medium text-muted-foreground">Müşteri</div>
              <div className="font-medium">{detail.customerName ?? "—"}</div>
              {detail.customerEmail && <div className="truncate text-xs text-muted-foreground">{detail.customerEmail}</div>}
              {detail.customerPhone && <div className="text-xs text-muted-foreground">{detail.customerPhone}</div>}
            </div>
            <div className="space-y-1 rounded-lg border p-3 text-sm">
              <div className="text-xs font-medium text-muted-foreground">Teslimat {detail.cargoProvider ? `· ${detail.cargoProvider}` : ""}</div>
              <div className="line-clamp-3 text-[13px]">{detail.shippingAddress || "—"}</div>
              {detail.cargoTrackingNumber && <div className="text-xs text-muted-foreground">Takip No: <span className="font-mono">{detail.cargoTrackingNumber}</span></div>}
              <div className="text-xs text-muted-foreground">Kaynak: {SRC[detail.source] ?? detail.source}</div>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-1.5 font-medium">Ürün</th><th className="px-3 py-1.5 font-medium">SKU/Barkod</th><th className="px-3 py-1.5 text-right font-medium">Adet</th><th className="px-3 py-1.5 text-right font-medium">Birim</th><th className="px-3 py-1.5 text-right font-medium">Toplam</th><th className="px-3 py-1.5 text-right font-medium">Kâr</th></tr>
              </thead>
              <tbody>
                {detail.items.length === 0 && <tr><td colSpan={6} className="px-3 py-4 text-center text-muted-foreground">Kalem yok.</td></tr>}
                {detail.items.map((it) => (
                  <tr key={it.id} className="border-t">
                    <td className="px-3 py-1.5">
                      {it.mscId
                        ? <a href={`/msc/${it.mscId}`} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">{it.productName || it.mscName || it.sku || it.barcode || "—"}</a>
                        : <span>{it.productName || it.mscName || it.sku || it.barcode || "—"}</span>}
                      {lineStateFor.get(it.id) === "removed" && <div><Badge variant="destructive" className="mt-1 text-[10px] font-medium" title="Bu ürün artık sitede yok (silinmiş ya da çöpte)">Siteden Kaldırıldı</Badge></div>}
                      {lineStateFor.get(it.id) === "unpublished" && <div><Badge variant="secondary" className="mt-1 text-[10px] font-medium" title="Ürün sitede duruyor ama yayında değil (taslak/özel)">Yayında Değil</Badge></div>}
                      {(pzFor.get(it.id) ?? []).map((set, si) => (
                        <div key={si} className="mt-1.5 space-y-0.5 rounded-md border border-sky-200 bg-sky-50/60 px-2 py-1.5 text-xs dark:border-sky-900 dark:bg-sky-950/30">
                          <div className="font-medium text-sky-800 dark:text-sky-300">Kişiselleştirme{(pzFor.get(it.id)?.length ?? 0) > 1 ? ` ${si + 1}` : ""}</div>
                          {set.map((v, vi) => (
                            <div key={vi} className="flex flex-wrap gap-1">
                              <span className="text-muted-foreground">{v.label}:</span>
                              {v.url
                                ? <a href={v.url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">{v.type === "image" ? "🖼 " : "📎 "}{v.value || "Dosya"}</a>
                                : <span className="whitespace-pre-wrap font-medium">{v.value}</span>}
                              {v.price ? <span className="text-muted-foreground">(+{v.price})</span> : null}
                            </div>
                          ))}
                        </div>
                      ))}
                      {it.mscId && printInfo[it.mscId] && (
                        <div className="mt-1.5 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="border-violet-300 text-[10px] font-medium text-violet-700 dark:text-violet-300"><Printer className="mr-1 size-3" /> Baskılı</Badge>
                            <ModelPageLink url={printInfo[it.mscId].url} site={printInfo[it.mscId].site} />
                          </div>
                          {printInfo[it.mscId].files.map((f) => <PrintFileRow key={f.id} file={f} />)}
                          {printInfo[it.mscId].files.length === 0 && <p className="text-[11px] text-muted-foreground">Baskı dosyası yok — ürün kartı &gt; Baskı Dosyaları&apos;ndan .3mf yükleyebilirsiniz.</p>}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-xs text-muted-foreground">{it.sku || it.barcode || "—"}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{it.quantity}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmtMoney(it.unitPrice, detail.currency)}</td>
                    <td className="px-3 py-1.5 text-right font-medium tabular-nums">{fmtMoney((parseFloat(String(it.unitPrice ?? "0")) || 0) * (Number(it.quantity) || 0), detail.currency)}</td>
                    <td className={`px-3 py-1.5 text-right tabular-nums ${it.lineProfit != null && Number(it.lineProfit) < 0 ? "text-destructive" : ""}`}>{it.lineProfit != null ? fmtMoney(it.lineProfit) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {detail.source === "trendyol" && <TrendyolDetails orderId={detail.id} currency={detail.currency} />}
          {isMpOrder && mpStatuses.length === 0 && <p className="text-xs text-muted-foreground">Bu pazaryeri için havuzdan durum yönetimi henüz yok; siparişi pazaryeri panelinden yönetin.</p>}
        </div>
      )}
    </Modal>
  );
}
/** Üst çubuk butonu + altında açılan küçük panel (dışarı tıklayınca / Esc ile kapanır). */
function HeaderPopover({ label, icon, badge, children }: { label: string; icon: React.ReactNode; badge?: number; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", onDown); document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button type="button" variant={open ? "secondary" : "outline"} size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {icon} {label}{badge ? <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{badge}</span> : null}<ChevronDown className="size-3.5 opacity-60" />
      </Button>
      {open && <div className="absolute right-0 top-full z-20 mt-1 w-72 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg">{children}</div>}
    </div>
  );
}
function Tile({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border bg-muted/30 px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`truncate text-[15px] font-semibold tabular-nums ${tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-destructive" : ""}`}>{value}</div>
    </div>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label>{children}</div>;
}

// İki-tutamaçlı tutar aralığı (progressbar): dolu bar + iki range girişi üst üste.
function RangeSlider({ label, min, maxV, max, onChange }: { label: string; min: number; maxV: number; max: number; onChange: (lo: number, hi: number) => void }) {
  const step = Math.max(1, Math.round(max / 200));
  const lo = Math.min(min, maxV), hi = Math.max(min, maxV);
  const pct = (v: number) => (max > 0 ? (v / max) * 100 : 0);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><Label className="text-xs">{label}</Label>
        <span className="text-xs tabular-nums text-muted-foreground">₺{lo.toLocaleString("tr-TR")} – ₺{hi.toLocaleString("tr-TR")}</span>
      </div>
      <div className="relative h-5">
        <div className="absolute top-1/2 h-1 w-full -translate-y-1/2 rounded-full bg-muted" />
        <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input type="range" min={0} max={max} step={step} value={lo} onChange={(e) => onChange(Math.min(Number(e.target.value), hi), hi)}
          className="pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-background" />
        <input type="range" min={0} max={max} step={step} value={hi} onChange={(e) => onChange(lo, Math.max(Number(e.target.value), lo))}
          className="pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-background" />
      </div>
    </div>
  );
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

/** Siparişler ayarları: varsayılan olarak hangi kaynakların siparişleri görünsün (hesap geneli, kaydedilir). */
function OrdersSettingsModal({ open, onClose, kinds, hidden, onSaved }: { open: boolean; onClose: () => void; kinds: string[]; hidden: string[]; onSaved: (hidden: string[]) => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setSel(new Set(kinds.filter((k) => !hidden.includes(k)))); }, [open, kinds, hidden]);
  const save = async () => {
    if (sel.size === 0) { toast.error("En az bir kaynak seçin."); return; }
    setSaving(true);
    try {
      const next = kinds.filter((k) => !sel.has(k));
      const r = await saveOrdersViewAction(next);
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
      onSaved(next); toast.success("Ayarlar kaydedildi"); onClose();
    } catch { toast.error("Kaydedilemedi, sayfayı yenileyip tekrar deneyin."); }
    finally { setSaving(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Siparişler Ayarları" className="max-w-md">
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">Sayfa açıldığında hangi kaynakların siparişleri görünsün? İşareti kaldırılan kaynağın siparişleri listede ve özet kartlarında (ciro, kâr) görünmez. Filtreler &gt; Kaynak&apos;tan o kaynağı seçerseniz yine görürsünüz.</p>
        <div className="space-y-2">
          {kinds.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 hover:bg-muted/40">
              <input type="checkbox" className="size-4" checked={sel.has(k)}
                onChange={(e) => setSel((p) => { const n = new Set(p); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />
              <span className="font-medium">{SRC[k] ?? k}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onClose}>Vazgeç</Button>
          <Button size="sm" onClick={save} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
        </div>
      </div>
    </Modal>
  );
}

const TY_STATUS: Record<string, string> = {
  Awaiting: "Ödeme onayı bekleniyor", Created: "Yeni", Picking: "Hazırlanıyor", Invoiced: "Faturalandı", ReadyToShip: "Kargoya hazır",
  Shipped: "Kargoda", AtCollectionPoint: "Teslim noktasında", Delivered: "Teslim edildi", UnDelivered: "Teslim edilemedi",
  Cancelled: "İptal", UnPacked: "Paket bölündü", Returned: "İade", UnSupplied: "Tedarik edilemedi", Repack: "Yeniden paketlendi",
};
const tyStatus = (s: string) => TY_STATUS[s] ?? s;
const fmtDt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Trendyol siparişinin canlı ayrıntıları (paket başına): adresler, fatura, kalem indirimleri, kargo/teslimat, durum geçmişi. */
function TrendyolDetails({ orderId, currency }: { orderId: string; currency: string }) {
  const [st, setSt] = useState<{ loading: boolean; error?: string; packages?: TyPackageDetail[] }>({ loading: true });
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let alive = true;
    setSt({ loading: true });
    trendyolOrderDetailAction(orderId)
      .then((r) => { if (alive) setSt({ loading: false, error: r.ok ? undefined : r.error, packages: r.packages }); })
      .catch(() => { if (alive) setSt({ loading: false, error: "Ayrıntılar alınamadı, tekrar deneyin." }); });
    return () => { alive = false; };
  }, [orderId, rev]);
  if (st.loading) return <div className="flex items-center gap-2 rounded-lg border p-3 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Trendyol&apos;dan ayrıntılar alınıyor…</div>;
  if (st.error) return <p className="rounded-lg border p-3 text-xs text-muted-foreground">Trendyol ayrıntıları: {st.error}</p>;
  return (
    <div className="space-y-3">
      {(st.packages ?? []).map((p) => (
        <div key={p.packageId} className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">Trendyol ayrıntıları</span>
            <Badge variant="outline">Paket {p.packageId}</Badge>
            <Badge variant="secondary">{tyStatus(p.status)}</Badge>
            {p.commercial && <Badge variant="outline">Kurumsal fatura</Badge>}
            {p.fastDelivery && <Badge variant="outline">Hızlı teslimat</Badge>}
            {p.micro && <Badge variant="outline">Mikro ihracat</Badge>}
            {p.giftBox && <Badge variant="outline">Hediye paketi</Badge>}
          </div>
          <TyPackageActions orderId={orderId} p={p} onChanged={() => setRev((x) => x + 1)} />

          <div className="grid gap-2 sm:grid-cols-2">
            <AddressBox title="Teslimat adresi" a={p.shipment} />
            <AddressBox title="Fatura adresi" a={p.invoice} />
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <KV k="Brüt tutar" v={fmtMoney(p.grossAmount, currency)} />
            <KV k="Satıcı indirimi" v={p.totalDiscount ? `− ${fmtMoney(p.totalDiscount, currency)}` : "—"} />
            <KV k="Trendyol indirimi" v={p.totalTyDiscount ? `− ${fmtMoney(p.totalTyDiscount, currency)}` : "—"} />
            <KV k="Ödenen" v={fmtMoney(p.totalPrice, currency)} />
            <KV k="Kargo" v={p.cargoProvider ?? "—"} />
            <KV k="Takip no" v={p.trackingLink ? <a href={p.trackingLink} target="_blank" rel="noopener noreferrer" className="font-mono text-primary hover:underline">{p.trackingNumber ?? "Takip"}</a> : <span className="font-mono">{p.trackingNumber ?? "—"}</span>} />
            <KV k="Desi" v={p.cargoDeci != null ? String(p.cargoDeci) : "—"} />
            <KV k="Sipariş tarihi" v={fmtDt(p.orderDate)} />
            <KV k="Son kargoya veriş" v={fmtDt(p.agreedDeliveryDate)} />
            <KV k="Tahmini teslim" v={p.estimatedDelivery.start || p.estimatedDelivery.end ? `${fmtDt(p.estimatedDelivery.start)} – ${fmtDt(p.estimatedDelivery.end)}` : "—"} />
            <KV k="Son değişiklik" v={fmtDt(p.lastModified)} />
            {p.customerEmail && <KV k="E-posta" v={p.customerEmail} />}
            {p.identityNumber && <KV k="T.C. kimlik" v={p.identityNumber} />}
            {p.invoiceLink && <KV k="Fatura" v={<a href={p.invoiceLink} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Faturayı aç</a>} />}
          </div>

          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="bg-muted/40 text-left text-muted-foreground">
                <tr><th className="px-2 py-1.5 font-medium">Ürün</th><th className="px-2 py-1.5 font-medium">Barkod / Stok kodu</th><th className="px-2 py-1.5 text-right font-medium">Adet</th><th className="px-2 py-1.5 text-right font-medium">Fiyat</th><th className="px-2 py-1.5 text-right font-medium">İndirim</th><th className="px-2 py-1.5 text-right font-medium">Ödenen</th><th className="px-2 py-1.5 font-medium">Durum</th></tr>
              </thead>
              <tbody>
                {p.lines.map((l, i) => (
                  <tr key={i} className="border-t align-top">
                    <td className="px-2 py-1.5">{l.name}{(l.color || l.size) && <div className="text-muted-foreground">{[l.color, l.size].filter(Boolean).join(" · ")}</div>}</td>
                    <td className="px-2 py-1.5 font-mono text-muted-foreground">{l.barcode ?? "—"}{l.merchantSku && l.merchantSku !== l.barcode ? <div>{l.merchantSku}</div> : null}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{l.quantity}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{fmtMoney(l.price, currency)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{(l.discount ?? 0) + (l.tyDiscount ?? 0) > 0 ? `− ${fmtMoney((l.discount ?? 0) + (l.tyDiscount ?? 0), currency)}` : "—"}{l.tyDiscount ? <div className="text-muted-foreground">Trendyol: {fmtMoney(l.tyDiscount, currency)}</div> : null}</td>
                    <td className="px-2 py-1.5 text-right font-medium tabular-nums">{fmtMoney(l.amount ?? l.price, currency)}</td>
                    <td className="px-2 py-1.5">{l.status ? tyStatus(l.status) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {p.history.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">Durum geçmişi</div>
              <ol className="space-y-1 border-l pl-3 text-xs">
                {p.history.map((h, i) => <li key={i} className="flex gap-2"><span className="w-28 shrink-0 tabular-nums text-muted-foreground">{fmtDt(h.at)}</span><span>{tyStatus(h.status)}</span></li>)}
              </ol>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
/** Trendyol paket işlemleri: etiket yazdır, fatura gönder (link/dosya), paketi böl — gönderimler onayla. */
function TyPackageActions({ orderId, p, onChanged }: { orderId: string; p: TyPackageDetail; onChanged: () => void }) {
  const [mode, setMode] = useState<"" | "invoice" | "split">("");
  const [link, setLink] = useState(""); const [file, setFile] = useState<File | null>(null);
  const [invNo, setInvNo] = useState(""); const [invDate, setInvDate] = useState("");
  const [sel, setSel] = useState<number[]>([]); const [busy, setBusy] = useState(false);
  const closed = ["Cancelled", "UnSupplied", "UnPacked", "Returned"].includes(p.status);
  const canSplit = ["Created", "Picking", "Invoiced"].includes(p.status) && p.lines.filter((l) => l.lineId != null).length > 1;
  const sendInvoice = async () => {
    if (!link.trim() && !file) { toast.error("Fatura bağlantısı girin ya da dosya seçin"); return; }
    const ok = await confirmDialog({ title: "Faturayı Trendyol'a gönder", text: `Paket ${p.packageId} için fatura gönderilecek. Trendyol bir pakete yalnız bir fatura kabul eder; yanlışsa Trendyol panelinden silmeniz gerekir.`, confirmText: "Gönder" });
    if (!ok) return;
    setBusy(true);
    try {
      let r: { ok: boolean; error?: string };
      if (file) {
        const fd = new FormData();
        fd.set("orderId", orderId); fd.set("packageId", p.packageId); fd.set("file", file);
        if (invNo.trim()) fd.set("invoiceNumber", invNo.trim()); if (invDate) fd.set("invoiceDate", invDate);
        r = await tyInvoiceFileAction(fd);
      } else r = await tyInvoiceLinkAction(orderId, p.packageId, link, invNo || undefined, invDate || undefined);
      if (!r.ok) { toast.error(r.error ?? "Gönderilemedi"); return; }
      toast.success("Fatura Trendyol'a gönderildi"); setMode(""); onChanged();
    } catch (e) { toast.error(`Gönderilemedi: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const split = async () => {
    const ok = await confirmDialog({ title: "Paketi böl", text: `Seçilen ${sel.length} kalem yeni bir pakete ayrılacak. Bu işlem geri alınamaz; mevcut paket numarası geçersiz olur ve yeni paketler birkaç saniye içinde oluşur.`, confirmText: "Böl", danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await tySplitPackageAction(orderId, p.packageId, sel);
      if (!r.ok) { toast.error(r.error ?? "Bölünemedi"); return; }
      toast.success("Paket bölündü; yeni paketler birkaç saniye içinde görünür"); setMode(""); setSel([]);
      setTimeout(onChanged, 4000);
    } catch (e) { toast.error(`Bölünemedi: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  if (closed) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {p.trackingNumber && <Button asChild size="sm" variant="outline"><a href={`/channels/orders/ty-label/${orderId}?pkg=${p.packageId}`} target="_blank" rel="noopener noreferrer"><Printer className="size-3.5" /> Kargo etiketi yazdır</a></Button>}
        {!p.invoiceLink && <Button size="sm" variant={mode === "invoice" ? "default" : "outline"} onClick={() => setMode(mode === "invoice" ? "" : "invoice")}>Fatura gönder</Button>}
        {canSplit && <Button size="sm" variant={mode === "split" ? "default" : "outline"} onClick={() => setMode(mode === "split" ? "" : "split")}>Paketi böl</Button>}
      </div>
      {mode === "invoice" && (
        <div className="space-y-2 rounded-md border bg-muted/20 p-2.5 text-xs">
          <Input value={link} onChange={(e) => { setLink(e.target.value); if (e.target.value) setFile(null); }} placeholder="e-Arşiv / e-Fatura bağlantısı (https://…)" disabled={!!file} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">ya da dosya:</span>
            <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => { setFile(e.target.files?.[0] ?? null); if (e.target.files?.[0]) setLink(""); }} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input value={invNo} onChange={(e) => setInvNo(e.target.value)} placeholder="Fatura no (isteğe bağlı, 16 karakter)" />
            <Input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} />
          </div>
          <div className="flex justify-end"><Button size="sm" onClick={sendInvoice} disabled={busy}>{busy && <Loader2 className="size-3.5 animate-spin" />} Gönder</Button></div>
        </div>
      )}
      {mode === "split" && (
        <div className="space-y-2 rounded-md border bg-muted/20 p-2.5 text-xs">
          <div className="text-muted-foreground">Yeni pakete gidecek kalemleri seçin (en az biri bu pakette kalmalı):</div>
          {p.lines.filter((l) => l.lineId != null).map((l) => (
            <label key={l.lineId} className="flex items-center gap-2">
              <input type="checkbox" checked={sel.includes(l.lineId!)} onChange={(e) => setSel((s) => e.target.checked ? [...s, l.lineId!] : s.filter((x) => x !== l.lineId))} />
              <span>{l.quantity} × {l.name}</span>
            </label>
          ))}
          <div className="flex justify-end"><Button size="sm" variant="destructive" onClick={split} disabled={busy || !sel.length}>{busy && <Loader2 className="size-3.5 animate-spin" />} Böl</Button></div>
        </div>
      )}
    </div>
  );
}
function AddressBox({ title, a }: { title: string; a: TyPackageDetail["shipment"] }) {
  return (
    <div className="space-y-0.5 rounded-md border bg-muted/20 p-2.5 text-xs">
      <div className="font-medium text-muted-foreground">{title}</div>
      {!a ? <div>—</div> : <>
        <div className="font-medium text-foreground">{a.name ?? "—"}{a.company ? ` · ${a.company}` : ""}</div>
        {a.address && <div>{a.address}</div>}
        <div>{[a.neighborhood, a.district, a.city, a.postalCode].filter(Boolean).join(" / ")}</div>
        {a.phone && <div className="text-muted-foreground">Tel: {a.phone}</div>}
        {(a.taxOffice || a.taxNumber) && <div className="text-muted-foreground">Vergi: {[a.taxOffice, a.taxNumber].filter(Boolean).join(" · ")}</div>}
      </>}
    </div>
  );
}
function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="min-w-0 rounded-md bg-muted/30 px-2 py-1.5"><div className="text-[11px] text-muted-foreground">{k}</div><div className="truncate font-medium">{v}</div></div>;
}

/** Pazaryeri siparişinde kargoya teslim son tarihi yaklaştı/geçtiyse küçük uyarı (kargolanmamış siparişlerde). */
function ShipDeadlineBadge({ shipBy, status }: { shipBy?: string | null; status: string }) {
  const state = shipDeadlineState(shipBy, status);
  if (!shipBy || !state || state === "ok") return null;
  return (
    <span title={`Kargoya teslim son tarihi: ${new Date(shipBy).toLocaleString("tr-TR")}`}
      className={`ml-1 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${state === "late" ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"}`}>
      <Truck className="size-3" /> {shipDeadlineText(shipBy)}
    </span>
  );
}
