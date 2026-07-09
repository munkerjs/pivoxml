"use client";
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Loader2, PlugZap, RefreshCw, Save, Trash2, ChevronLeft, ChevronRight, ExternalLink, Boxes, GitMerge, Calculator, ClipboardList, History as HistoryIcon, Settings as SettingsIcon, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Modal } from "@/components/ui/Modal";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { Plus, PackageSearch, SlidersHorizontal } from "lucide-react";
import type { MpProduct, MpOrder } from "@/lib/marketplace/types";
import { testMarketplace, updateMarketplace, deleteMarketplaces, fetchMpProducts, fetchMpOrders, fetchSyncLogs, listPublishTargets, getPublishFacets } from "../actions";
import type { SyncLogRow, MscPublishTarget, PublishTargetFilter, PublishFilterFacets } from "@velocity/db";
import { ReconcileTab } from "../../channels/[id]/ReconcileTab";
import { TrendyolPublish } from "../../msc/[id]/TrendyolPublish";

export interface MpChannelView { id: string; name: string; type: string; sellerId: string | null; testMode: boolean; status: boolean; hasSecret: boolean; apiKey: string | null }

const money = (n: number, cur = "TRY") => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + (cur === "TRY" ? " ₺" : ` ${cur}`);
const MP_TYPE_LABEL: Record<string, string> = { trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };

const STATUS_OPTS = [
  { value: "Created", label: "Yeni" }, { value: "Picking", label: "Hazırlanıyor" }, { value: "Invoiced", label: "Faturalandı" },
  { value: "Shipped", label: "Kargoda" }, { value: "Delivered", label: "Teslim Edildi" }, { value: "Cancelled", label: "İptal" },
];
const statusTone = (s: string): "success" | "secondary" | "destructive" | "outline" =>
  s === "Delivered" ? "success" : ["Cancelled", "UnDelivered", "Returned", "UnSupplied"].includes(s) ? "destructive" : ["Created", "Picking"].includes(s) ? "outline" : "secondary";
const statusLabel = (s: string) => STATUS_OPTS.find((o) => o.value === s)?.label ?? s;

type SectionId = "products" | "orders" | "reconcile" | "commission" | "history" | "settings";
const NAV: { group: string; items: { id: SectionId; label: string; icon: typeof Boxes }[] }[] = [
  { group: "Katalog", items: [
    { id: "products", label: "Ürünler", icon: Boxes },
    { id: "reconcile", label: "Devralma", icon: GitMerge },
    { id: "commission", label: "Komisyon Hesabı", icon: Calculator },
  ] },
  { group: "Sipariş & Kayıt", items: [
    { id: "orders", label: "Siparişler", icon: ClipboardList },
    { id: "history", label: "Geçmiş", icon: HistoryIcon },
  ] },
  { group: "Yönetim", items: [
    { id: "settings", label: "Ayarlar", icon: SettingsIcon },
  ] },
];

export function MarketplaceDetail({ channel }: { channel: MpChannelView }) {
  const [active, setActive] = React.useState<SectionId>("products");
  return (
    <div className="mx-auto max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href="/marketplaces"><ArrowLeft className="size-4" /> Pazaryerlerim&apos;e Dön</Link>
      </Button>
      <div className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">{MP_TYPE_LABEL[channel.type] ?? channel.type}</Badge>
          {channel.testMode && <Badge variant="outline">Test</Badge>}
          {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
          <span className="font-mono text-xs text-muted-foreground">Satıcı ID: {channel.sellerId ?? "—"}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        {/* Sol accordion menü */}
        <nav className="space-y-2">
          {NAV.map((g) => (
            <details key={g.group} open className="rounded-lg border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {g.group}<ChevronDown className="size-3.5" />
              </summary>
              <div className="space-y-0.5 px-1.5 pb-1.5">
                {g.items.map((it) => {
                  const Icon = it.icon;
                  return (
                    <button key={it.id} onClick={() => setActive(it.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${active === it.id ? "bg-primary/10 font-medium text-primary" : "text-foreground hover:bg-accent"}`}>
                      <Icon className="size-4" /> {it.label}
                    </button>
                  );
                })}
              </div>
            </details>
          ))}
        </nav>

        {/* Sağ içerik */}
        <div className="min-w-0">
          {active === "products" && <ProductsTab channelId={channel.id} />}
          {active === "orders" && <OrdersTab channelId={channel.id} />}
          {active === "reconcile" && <ReconcileTab channelId={channel.id} />}
          {active === "commission" && <CommissionTab />}
          {active === "history" && <HistoryTab channelId={channel.id} />}
          {active === "settings" && <SettingsTab channel={channel} />}
        </div>
      </div>
    </div>
  );
}

// ————————————————————————— Komisyon Hesabı —————————————————————————
function CommissionTab() {
  const [salePrice, setSalePrice] = React.useState("100");
  const [commission, setCommission] = React.useState("15");
  const [cargo, setCargo] = React.useState("0");
  const [service, setService] = React.useState("0");
  const [cost, setCost] = React.useState("0");

  const n = (v: string) => parseFloat(v.replace(",", ".")) || 0;
  const sale = n(salePrice), comPct = n(commission), cargoC = n(cargo), svc = n(service), c = n(cost);
  const comAmt = sale * comPct / 100;
  const deductions = comAmt + cargoC + svc;
  const payout = sale - deductions;      // eline geçen (KDV/stopaj hariç kabaca)
  const profit = payout - c;             // net kâr
  const margin = sale > 0 ? (profit / sale) * 100 : 0;

  const Row = ({ label, val, tone }: { label: string; val: number; tone?: "neg" | "pos" | "muted" }) => (
    <div className="flex items-center justify-between border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={`tabular-nums font-medium ${tone === "neg" ? "text-destructive" : tone === "pos" ? "text-emerald-600" : ""}`}>{money(val)}</span>
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardContent className="space-y-3 pt-6">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Calculator className="size-4 text-primary" /> Komisyon & Net Kazanç Hesabı</h3>
        <p className="text-xs text-muted-foreground">Trendyol kategori komisyon oranını satıcı panelinden girin (kategoriye göre değişir). Değerler KDV dahil satış fiyatı üzerinden hesaplanır.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Satış Fiyatı (KDV dahil ₺)"><Input type="number" min="0" step="0.01" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} /></Field>
          <Field label="Komisyon Oranı (%)"><Input type="number" min="0" step="0.1" value={commission} onChange={(e) => setCommission(e.target.value)} /></Field>
          <Field label="Kargo / Desi Bedeli (₺)"><Input type="number" min="0" step="0.01" value={cargo} onChange={(e) => setCargo(e.target.value)} /></Field>
          <Field label="Hizmet / İşlem Bedeli (₺)"><Input type="number" min="0" step="0.01" value={service} onChange={(e) => setService(e.target.value)} /></Field>
          <Field label="Ürün Maliyeti (₺, opsiyonel)"><Input type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        </div>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <h3 className="mb-3 text-sm font-semibold">Sonuç</h3>
        <Row label="Satış Fiyatı" val={sale} />
        <Row label={`Komisyon (%${comPct})`} val={-comAmt} tone="neg" />
        <Row label="Kargo / Desi" val={-cargoC} tone="neg" />
        <Row label="Hizmet Bedeli" val={-svc} tone="neg" />
        <div className="flex items-center justify-between border-y-2 py-2 text-sm font-semibold">
          <span>Eline Geçen</span><span className="tabular-nums">{money(payout)}</span>
        </div>
        {c > 0 && <Row label="Ürün Maliyeti" val={-c} tone="neg" />}
        <div className="mt-2 flex items-center justify-between rounded-lg bg-muted/50 px-3 py-3">
          <span className="text-sm font-medium">Net Kâr</span>
          <span className={`text-lg font-bold tabular-nums ${profit >= 0 ? "text-emerald-600" : "text-destructive"}`}>{money(profit)} · %{margin.toFixed(1)}</span>
        </div>
      </CardContent></Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

// ————————————————————————— Ürünler —————————————————————————
function ProductsTab({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<MpProduct[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [q, setQ] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [sendMsc, setSendMsc] = React.useState<string | null>(null);
  const size = 25;

  const load = React.useCallback(async (p: number, query: string) => {
    setLoading(true);
    const r = await fetchMpProducts(channelId, p, size, query || undefined);
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Ürünler alınamadı"); return; }
    setItems(r.items ?? []); setTotal(r.total ?? 0);
  }, [channelId]);

  React.useEffect(() => { load(0, ""); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { setPage(0); load(0, q); } }} placeholder="Barkod ile ara…" className="w-64" />
        <Button variant="outline" size="sm" onClick={() => { setPage(0); load(0, q); }} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <Button size="sm" onClick={() => setPickerOpen(true)}><Plus className="size-4" /> Yeni Ürün Ekle</Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} ürün</span>
      </div>

      {/* Ürün seçici (yayınlanan/işlem bekleyenlerden) */}
      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="Trendyol'a Gönderilecek Ürünü Seç" className="max-w-3xl">
        <ProductPicker channelId={channelId} onPick={(id) => { setPickerOpen(false); setSendMsc(id); }} />
      </Modal>

      {/* Seçilen ürün için yayın modalı */}
      <Modal open={!!sendMsc} onClose={() => setSendMsc(null)} title="Pazaryerine Yayınla (Trendyol)" className="max-w-4xl">
        {sendMsc && <TrendyolPublish mscId={sendMsc} channelId={channelId} onDone={() => { setSendMsc(null); load(0, q); }} />}
      </Modal>
      <Card><CardContent className="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Görsel</th><th className="p-3">Ürün</th><th className="p-3">Barkod</th><th className="p-3">Stok Kodu</th>
            <th className="p-3 text-right">Satış Fiyatı</th><th className="p-3 text-right">Stok</th><th className="p-3">Durum</th>
          </tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Ürün yok."}</td></tr>}
            {items.map((p) => (
              <tr key={p.barcode + (p.stockCode ?? "")} className="border-b last:border-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <td className="p-3">{p.imageUrl ? <img src={p.imageUrl} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />}</td>
                <td className="max-w-[280px] truncate p-3 font-medium" title={p.title}>
                  {p.productUrl ? <a href={p.productUrl} target="_blank" rel="noreferrer" className="hover:underline">{p.title} <ExternalLink className="inline size-3 text-muted-foreground" /></a> : p.title}
                </td>
                <td className="p-3 font-mono text-xs">{p.barcode}</td>
                <td className="p-3 font-mono text-xs">{p.stockCode ?? "—"}</td>
                <td className="p-3 text-right tabular-nums">{p.salePrice != null ? money(p.salePrice) : "—"}</td>
                <td className="p-3 text-right tabular-nums">{p.quantity}</td>
                <td className="p-3">{p.approved ? <Badge variant="success">Onaylı</Badge> : <Badge variant="outline">Onay Bekliyor</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); load(p, q); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1} / {Math.max(1, Math.ceil(total / size))}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * size >= total || loading} onClick={() => { const p = page + 1; setPage(p); load(p, q); }}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

// ————————————————————————— Ürün Seçici (yayınlanan/işlem bekleyenlerden) —————————————————————————
function ProductPicker({ channelId, onPick }: { channelId: string; onPick: (mscId: string) => void }) {
  const [q, setQ] = React.useState("");
  const [applied, setApplied] = React.useState<PublishTargetFilter>({});     // uygulanmış offcanvas filtreleri
  const [draft, setDraft] = React.useState<PublishTargetFilter>({});          // offcanvas taslak
  const [items, setItems] = React.useState<MscPublishTarget[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [hasMore, setHasMore] = React.useState(true);
  const [facets, setFacets] = React.useState<PublishFilterFacets | null>(null);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const loadingRef = React.useRef(false);

  const effFilter = React.useMemo<PublishTargetFilter>(() => ({ ...applied, q: q.trim() || undefined }), [applied, q]);

  const load = React.useCallback(async (reset: boolean, filter: PublishTargetFilter) => {
    if (loadingRef.current) return;
    loadingRef.current = true; setLoading(true);
    const offset = reset ? 0 : items.length;
    const r = await listPublishTargets(channelId, filter, offset);
    loadingRef.current = false; setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Ürünler alınamadı"); return; }
    const got = r.items ?? [];
    setItems((cur) => (reset ? got : [...cur, ...got]));
    setHasMore(got.length === 30);
  }, [channelId, items.length]);

  React.useEffect(() => { getPublishFacets().then((r) => { if (r.ok) setFacets(r.facets ?? null); }); }, []);
  // Arama/filtre değişince baştan yükle (debounce).
  React.useEffect(() => {
    const h = setTimeout(() => load(true, effFilter), 300);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effFilter]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || loadingRef.current || !hasMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) load(false, effFilter);
  };

  const activeCount = Object.entries(applied).filter(([, v]) => v != null && v !== "").length;
  const facetOpts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <PackageSearch className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı / SKU / barkod ara…" className="pl-8" />
        </div>
        <Button variant="outline" onClick={() => { setDraft(applied); setFiltersOpen(true); }}>
          <SlidersHorizontal className="size-4" /> Filtreler{activeCount > 0 && <Badge variant="secondary" className="ml-1">{activeCount}</Badge>}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Bu kanalda zaten yayında olanlar listelenmez. <strong>Konum</strong> = ürünün yayında olduğu diğer kanallar.</p>

      <div ref={scrollRef} onScroll={onScroll} className="max-h-[55vh] space-y-1.5 overflow-auto pr-1">
        {items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 rounded-lg border p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {it.image ? <img src={it.image} alt="" className="size-12 shrink-0 rounded border object-cover" /> : <div className="size-12 shrink-0 rounded border bg-muted" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{it.name}</p>
              <p className="text-xs text-muted-foreground">{it.sku || "SKU yok"}{it.barcode && ` · ${it.barcode}`} · stok {it.stock}{it.brand && ` · ${it.brand}`}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {it.category && <Badge variant="outline" className="text-[10px]">{it.category}</Badge>}
                {it.locations.length > 0
                  ? it.locations.map((loc) => <Badge key={loc} variant="secondary" className="text-[10px]">📍 {loc}</Badge>)
                  : <span className="text-[10px] text-muted-foreground">Havuzda / işlem bekliyor</span>}
              </div>
            </div>
            <Button size="sm" onClick={() => onPick(it.id)}>Seç & Gönder</Button>
          </div>
        ))}
        {loading && <div className="py-4 text-center text-sm text-muted-foreground"><Loader2 className="inline size-4 animate-spin" /> Yükleniyor…</div>}
        {!loading && items.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">Ürün bulunamadı.</div>}
        {!loading && !hasMore && items.length > 0 && <div className="py-3 text-center text-xs text-muted-foreground">Tüm sonuçlar yüklendi.</div>}
      </div>

      {/* Filtre offcanvas */}
      <Offcanvas open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Ürün Filtreleri"
        footer={
          <div className="flex justify-between gap-2">
            <Button variant="outline" onClick={() => { setDraft({}); setApplied({}); setFiltersOpen(false); }}>Temizle</Button>
            <Button onClick={() => { setApplied(draft); setFiltersOpen(false); }}>Uygula</Button>
          </div>
        }>
        <div className="space-y-4">
          <FilterField label="Marka">
            <SearchSelect value={draft.brand ?? ""} onChange={(v) => setDraft((d) => ({ ...d, brand: v || undefined }))} allLabel="Tümü" options={facetOpts(facets?.brands ?? [])} />
          </FilterField>
          <FilterField label="Kategori">
            <SearchSelect value={draft.category ?? ""} onChange={(v) => setDraft((d) => ({ ...d, category: v || undefined }))} allLabel="Tümü" options={facetOpts(facets?.categories ?? [])} />
          </FilterField>
          <FilterField label="Tedarikçi">
            <SearchSelect value={draft.supplierId ?? ""} onChange={(v) => setDraft((d) => ({ ...d, supplierId: v || undefined }))} allLabel="Tümü" options={(facets?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))} />
          </FilterField>
          <FilterField label="Feed">
            <SearchSelect value={draft.feedId ?? ""} onChange={(v) => setDraft((d) => ({ ...d, feedId: v || undefined }))} allLabel="Tümü" options={(facets?.feeds ?? []).map((f) => ({ value: f.id, label: f.name }))} />
          </FilterField>
          <div className="grid grid-cols-2 gap-3">
            <FilterField label="Min. Stok"><Input type="number" min="0" value={draft.minStock ?? ""} onChange={(e) => setDraft((d) => ({ ...d, minStock: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
            <FilterField label="Maks. Stok"><Input type="number" min="0" value={draft.maxStock ?? ""} onChange={(e) => setDraft((d) => ({ ...d, maxStock: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
          </div>
        </div>
      </Offcanvas>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

// ————————————————————————— Siparişler —————————————————————————
function OrdersTab({ channelId }: { channelId: string }) {
  const [items, setItems] = React.useState<MpOrder[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [days, setDays] = React.useState("14");
  const [status, setStatus] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (p: number, d: string, st: string) => {
    setLoading(true);
    const r = await fetchMpOrders(channelId, { days: parseInt(d, 10) || 14, status: st || undefined, page: p });
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Siparişler alınamadı"); return; }
    setItems(r.items ?? []); setTotal(r.total ?? 0);
  }, [channelId]);

  React.useEffect(() => { load(0, "14", ""); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchSelect value={days} onChange={(v) => { setDays(v || "14"); setPage(0); load(0, v || "14", status); }} allLabel="Son 14 gün"
          options={[{ value: "7", label: "Son 7 gün" }, { value: "14", label: "Son 14 gün" }, { value: "30", label: "Son 30 gün" }, { value: "90", label: "Son 90 gün" }]} />
        <div className="w-44"><SearchSelect value={status} onChange={(v) => { setStatus(v); setPage(0); load(0, days, v); }} allLabel="Tüm durumlar" options={STATUS_OPTS} /></div>
        <Button variant="outline" size="sm" onClick={() => load(page, days, status)} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile
        </Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} sipariş</span>
      </div>
      <Card><CardContent className="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Sipariş No</th><th className="p-3">Tarih</th><th className="p-3">Müşteri</th><th className="p-3">Ürünler</th>
            <th className="p-3 text-right">Tutar</th><th className="p-3">Kargo Takip</th><th className="p-3">Durum</th>
          </tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Sipariş yok."}</td></tr>}
            {items.map((o) => (
              <tr key={o.id} className="border-b align-top last:border-0">
                <td className="p-3 font-mono text-xs">{o.orderNumber}</td>
                <td className="whitespace-nowrap p-3">{o.orderDate ? o.orderDate instanceof Date ? o.orderDate.toLocaleString("tr-TR") : new Date(o.orderDate).toLocaleString("tr-TR") : "—"}</td>
                <td className="p-3">{o.customer}</td>
                <td className="max-w-[280px] p-3">
                  {o.lines.map((l, i) => <div key={i} className="truncate text-xs" title={l.productName}>{l.quantity}× {l.productName}</div>)}
                </td>
                <td className="p-3 text-right font-semibold tabular-nums">{money(o.totalPrice, o.currency)}</td>
                <td className="p-3 font-mono text-xs">{o.cargoTrackingNumber ?? "—"}{o.cargoProvider && <div className="text-muted-foreground">{o.cargoProvider}</div>}</td>
                <td className="p-3"><Badge variant={statusTone(o.status)}>{statusLabel(o.status)}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); load(p, days, status); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * 50 >= total || loading} onClick={() => { const p = page + 1; setPage(p); load(p, days, status); }}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

// ————————————————————————— Geçmiş (senkron kayıtları) —————————————————————————
const ACTION_LABEL: Record<string, string> = {
  "price-stock": "Fiyat/Stok", publish: "Yayınlama", "stock-zero": "Stok Sıfırlama", unpublish: "Yayından Kaldırma", link: "Ürüne Bağlama",
};
const SOURCE_LABEL: Record<string, string> = { "feed-sync": "XML Senkronu", manual: "Manuel", publish: "Yayınlama", adopt: "Devralma" };

function HistoryTab({ channelId }: { channelId: string }) {
  const [rows, setRows] = React.useState<SyncLogRow[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(0);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (p: number) => {
    setLoading(true);
    const r = await fetchSyncLogs(channelId, p);
    setLoading(false);
    if (!r.ok) { toast.error(r.error ?? "Geçmiş alınamadı"); return; }
    setRows(r.rows ?? []); setTotal(r.total ?? 0);
  }, [channelId]);
  React.useEffect(() => { load(0); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => load(page)} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        <span className="ml-auto text-sm text-muted-foreground">{total.toLocaleString("tr-TR")} kayıt</span>
      </div>
      <Card><CardContent className="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th className="p-3">Tarih</th><th className="p-3">İşlem</th><th className="p-3">Barkod</th>
            <th className="p-3 text-right">Fiyat</th><th className="p-3 text-right">Stok</th><th className="p-3">Kaynak</th><th className="p-3">Not / Batch</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? "Yükleniyor…" : "Henüz kayıt yok — ilk fiyat/stok senkronunda dolar."}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="whitespace-nowrap p-3">{new Date(r.createdAt).toLocaleString("tr-TR")}</td>
                <td className="p-3"><Badge variant={r.action === "stock-zero" || r.action === "unpublish" ? "destructive" : r.action === "publish" || r.action === "link" ? "success" : "secondary"}>{ACTION_LABEL[r.action] ?? r.action}</Badge></td>
                <td className="p-3 font-mono text-xs">{r.sku}</td>
                <td className="p-3 text-right tabular-nums">{r.salePrice != null ? money(Number(r.salePrice)) : "—"}</td>
                <td className="p-3 text-right tabular-nums">{r.quantity ?? "—"}</td>
                <td className="p-3 text-xs">{SOURCE_LABEL[r.source] ?? r.source}</td>
                <td className="max-w-[220px] truncate p-3 text-xs text-muted-foreground" title={r.note ?? r.batchId ?? undefined}>{r.note ?? (r.batchId ? `batch: ${r.batchId.slice(0, 12)}…` : "—")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0 || loading} onClick={() => { const p = page - 1; setPage(p); load(p); }}><ChevronLeft className="size-4" /> Önceki</Button>
        <span className="text-sm text-muted-foreground">Sayfa {page + 1}</span>
        <Button variant="outline" size="sm" disabled={(page + 1) * 50 >= total || loading} onClick={() => { const p = page + 1; setPage(p); load(p); }}>Sonraki <ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

// ————————————————————————— Ayarlar —————————————————————————
function SettingsTab({ channel }: { channel: MpChannelView }) {
  const router = useRouter();
  const [f, setF] = React.useState({ name: channel.name, sellerId: channel.sellerId ?? "", apiKey: "", apiSecret: "", testMode: channel.testMode, status: channel.status });
  const [busy, setBusy] = React.useState<"save" | "test" | "del" | null>(null);
  const [delOpen, setDelOpen] = React.useState(false);

  const save = async () => {
    setBusy("save");
    const r = await updateMarketplace(channel.id, {
      name: f.name, sellerId: f.sellerId, testMode: f.testMode, status: f.status,
      ...(f.apiKey ? { apiKey: f.apiKey } : {}), ...(f.apiSecret ? { apiSecret: f.apiSecret } : {}),
    });
    setBusy(null);
    if (r.ok) { toast.success("Kaydedildi"); router.refresh(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  const test = async () => {
    setBusy("test");
    const r = await testMarketplace(channel.id);
    setBusy(null);
    if (r.ok) toast.success("Bağlantı başarılı ✅"); else toast.error(r.error ?? "Bağlantı hatası");
  };
  const del = async () => {
    setBusy("del");
    const r = await deleteMarketplaces([channel.id]);
    setBusy(null);
    if (r.ok) { toast.success("Pazaryeri bağlantısı silindi"); router.push("/marketplaces"); } else toast.error(r.error ?? "Silinemedi");
  };

  return (
    <Card><CardContent className="max-w-xl space-y-4 pt-6">
      <div className="space-y-1.5"><Label>Hesap Adı</Label><Input value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} /></div>
      <div className="space-y-1.5"><Label>Satıcı ID (Cari ID)</Label><Input value={f.sellerId} onChange={(e) => setF((s) => ({ ...s, sellerId: e.target.value }))} className="font-mono" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>API Key</Label><Input value={f.apiKey} onChange={(e) => setF((s) => ({ ...s, apiKey: e.target.value }))} placeholder={channel.apiKey ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="off" /></div>
        <div className="space-y-1.5"><Label>API Secret</Label><Input type="password" value={f.apiSecret} onChange={(e) => setF((s) => ({ ...s, apiSecret: e.target.value }))} placeholder={channel.hasSecret ? "•••• (değiştirmek için yazın)" : ""} className="font-mono" autoComplete="new-password" /></div>
      </div>
      <div className="flex items-center justify-between rounded-lg border p-3">
        <div className="text-sm font-medium">Stage (Test) Ortamı</div>
        <Switch checked={f.testMode} onCheckedChange={(v) => setF((s) => ({ ...s, testMode: v }))} />
      </div>
      <div className="flex items-center justify-between rounded-lg border p-3">
        <div className="text-sm font-medium">Aktif</div>
        <Switch checked={f.status} onCheckedChange={(v) => setF((s) => ({ ...s, status: v }))} />
      </div>
      <div className="flex justify-between gap-2 pt-2">
        <Button variant="destructive" onClick={() => setDelOpen(true)} disabled={busy !== null}><Trash2 className="size-4" /> Bağlantıyı Sil</Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={test} disabled={busy !== null}>{busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Test Et</Button>
          <Button onClick={save} disabled={busy !== null}>{busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
        </div>
      </div>
      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Pazaryeri Bağlantısını Sil">
        <div className="space-y-3">
          <p className="text-sm">Bu pazaryeri bağlantısı ve buna bağlı yayın kayıtları silinir. <strong>Pazaryerindeki ürünlerinize dokunulmaz.</strong></p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelOpen(false)}>Vazgeç</Button>
            <Button variant="destructive" onClick={del} disabled={busy === "del"}>Sil</Button>
          </div>
        </div>
      </Modal>
    </CardContent></Card>
  );
}
