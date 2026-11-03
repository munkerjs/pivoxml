"use client";
import React from "react";
import { ChannelLogoSettings } from "./ChannelLogoSettings";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, RefreshCw, ChevronLeft, ChevronRight, Loader2, ExternalLink, Clock, CheckCircle2 } from "lucide-react";
import type { ChannelRow } from "@velocity/db";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ChannelForm } from "../ChannelForm";
import { ChannelSyncFeed } from "../../feeds/products/ChannelSyncFeed";
import { ForceSyncProgressPanel } from "./ForceSyncProgressPanel";
import { WooApiUsagePanel } from "./WooApiUsagePanel";
import { DesignTab } from "./DesignTab";
import { channelOrdersEnabled } from "@/lib/channels/ordersEnabled";
import { CategoryManager, BrandManager, AttributeManager } from "./taxonomy/TaxonomyManagers";
import { BlogManager } from "./blog/BlogManager";
import { PageManager } from "./pages/PageManager";
import { ReconcileTab } from "./ReconcileTab";
import { OrphanProductsTab } from "./OrphanProductsTab";
import { fetchSiteProductsPage, fetchSiteOrdersPage, bulkSetOrderStatus, updateSiteProduct, setSiteOrdersEnabled, setSiteSeoPlugin, setSiteSyncConfig, getStoreCurrency, getProductMargins, getProductMscMap, fetchPoolCosts, forceSyncChannelPublished, cleanupDeletedFromChannel, getChannelSyncBacklog, type WooProduct, type WooOrder } from "./actions";
import { confirmDialog } from "@/lib/confirm";
import { listWooCategories, type WooCat } from "./taxonomyActions";
import { getIndexNowInfo, saveIndexNowKey } from "./blogActions";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { WooWebhookCard } from "./WooWebhookCard";
import { PivoseoCard } from "./PivoseoCard";
import { PluginModulesCard } from "./PluginModulesCard";
import { FeedsTab } from "./FeedsTab";

/** "Fiyatlarım ne zaman canlı olacak" görünürlüğü: bu kanalda senkron bekleyen ürün sayısı + kaba ETA.
 *  Arka plan drain 5 dk'da ≤400 iş çeker; anında için "Tüm Yayınları Yeniden Gönder" / feed resync kullanılır.
 *  Yalnız sekme aktifken poll eder (10 sn bekliyorsa, 60 sn boşsa). */
function SyncBacklogCard({ channelId, active }: { channelId: string; active: boolean }) {
  const [b, setB] = React.useState<{ pending: number; etaMin: number } | null>(null);
  React.useEffect(() => {
    if (!active) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = await getChannelSyncBacklog(channelId).catch(() => null);
      if (stop) return;
      setB(r);
      timer = setTimeout(tick, r && r.pending > 0 ? 10000 : 60000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [channelId, active]);
  if (!b) return null;
  const etaTxt = b.etaMin <= 0 ? "" : b.etaMin >= 60 ? `~${Math.floor(b.etaMin / 60)} sa ${b.etaMin % 60} dk` : `~${b.etaMin} dk`;
  if (b.pending <= 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
        <CheckCircle2 className="size-4 shrink-0" /> Senkron kuyruğu boş — bu sitedeki tüm fiyat/stok güncel.
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950/30">
      <div className="flex items-start gap-2">
        <Clock className="mt-0.5 size-4 shrink-0 animate-pulse text-sky-600 dark:text-sky-400" />
        <div>
          <p className="text-sky-900 dark:text-sky-100">
            <strong>{b.pending.toLocaleString("tr-TR")}</strong> ürün senkron bekliyor · kalan tahmini süre <strong>{etaTxt}</strong>
          </p>
          <p className="mt-0.5 text-xs text-sky-800/80 dark:text-sky-300/70">
            Arka planda otomatik gönderilir (5 dk&apos;da ≤400 ürün). Hemen göndermek için yukarıdaki <strong>&quot;Tüm Yayınları Yeniden Gönder&quot;</strong> ya da
            feed sayfasından <strong>&quot;Yayındaki ürünleri yeniden gönder&quot;</strong> kullan.
          </p>
        </div>
      </div>
    </div>
  );
}

const marginFmt = (m?: { marginType: string; marginValue: string | null }) => {
  if (!m || m.marginValue == null) return "—";
  const n = parseFloat(m.marginValue); if (isNaN(n)) return "—";
  const v = n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return m.marginType === "percent" ? `%${v}` : m.marginType === "multiplier" ? `×${v}` : `+${v}`;
};

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

export function SiteDetail({ channel }: { channel: ChannelRow }) {
  // Affiliate sitesi (purpose="affiliate"): e-ticaret sekmeleri (ürün/sipariş/senkron/devralma/feed/marka) yok.
  const isAffiliate = channel.purpose === "affiliate";
  const AFFILIATE_TABS = ["categories", "pages", "blog", "design", "apiload", "settings", "permissions"];
  const qTab = useSearchParams().get("tab");
  const initialTab = isAffiliate ? (qTab && AFFILIATE_TABS.includes(qTab) ? qTab : "design") : (qTab ?? "products");
  const [tab, setTab] = React.useState(initialTab);
  const [orphanBusy, setOrphanBusy] = React.useState(false);
  const [syncingAll, setSyncingAll] = React.useState(false);
  const [syncHelpOpen, setSyncHelpOpen] = React.useState(false);
  const syncHelpId = React.useId();
  const runSyncAll = async () => {
    if (!(await confirmDialog({
      title: `${channel.name}: tüm yayınları yeniden gönder`,
      text: "Yalnız bu sitedeki bağlı yayınlar, PivoXML’de kayıtlı fiyat/stok ve yayın ayarlarıyla değişiklik olmasa da yeniden senkronlanır. İzin verilen bekleyen içerik güncellemeleri de gönderilebilir. Tedarikçi XML’i okunmaz; feed kuralları yeniden çalıştırılmaz. Sitede elle değiştirdiğiniz fiyat/stok, senkronu açıksa paneldeki değerlerle değişebilir. İşlem siteye çok sayıda istek gönderebilir ve uzun sürebilir. İlerlemeyi Güncelleme Sırası sekmesinden izleyebilirsiniz. Başlatılsın mı?",
      confirmText: "Evet, başlat",
    }))) return;
    setSyncingAll(true);
    try {
      const r = await forceSyncChannelPublished(channel.id);
      if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
      if (r.count === 0) { toast.info("Bu sitede yayında ürün yok."); return; }
      setTab("sync"); // canlı ilerleme panelini göster
      if (r.alreadyRunning) toast.info("Zaten çalışan bir toplu senkron var — canlı ilerlemeyi aşağıda izleyebilirsin.");
      else toast.success(`${r.count} ürün yeniden gönderilmeye başlandı — canlı ilerleme aşağıda.`);
    } catch { toast.error("Başlatılamadı — bağlantı hatası."); }
    finally { setSyncingAll(false); }
  };
  // Sitede manuel silinen ürünlerin PivoXML'deki bayat yayın kayıtlarını temizle (siteden GERÇEK ürünleri okuyup
  // sitede olmayanları düşürür; gerçekten duranları korur; Woo'dan silmez; 0-okuma guard'lı).
  const [cleaning, setCleaning] = React.useState(false);
  const runCleanup = async () => {
    if (!(await confirmDialog({
      title: `${channel.name}: sitede silinmiş ürünleri temizle`,
      text: "Sitedeki GERÇEK ürünler okunur; PivoXML'de yayında görünen AMA sitede artık OLMAYAN ürünlerin kaydı düşürülür (İşlem Bekleyenler'e döner → baştan yayınlayabilirsin). Sitedeki gerçek ürünlere ve BAŞKA sitelerdeki yayınlara DOKUNULMAZ. Woo'dan hiçbir şey silinmez. Devam edilsin mi?",
      confirmText: "Evet, denetle & temizle",
    }))) return;
    setCleaning(true);
    try {
      const r = await cleanupDeletedFromChannel(channel.id);
      if (!r.ok) { toast.error(r.error ?? "Temizlenemedi"); return; }
      if (!r.dropped) toast.info(`Bayat kayıt bulunamadı (sitede ${r.siteHas} ürün var, hepsi PivoXML ile uyumlu).`);
      else toast.success(`${r.dropped} bayat yayın kaydı temizlendi (sitede duran ${r.siteHas} ürün korundu). Bu ürünler artık İşlem Bekleyenler'de.`);
    } catch { toast.error("Temizlenemedi — bağlantı hatası."); }
    finally { setCleaning(false); }
  };
  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link href={isAffiliate ? "/affiliate/sites" : "/channels"} aria-disabled={orphanBusy} onClick={event => { if (orphanBusy) event.preventDefault(); }}><ArrowLeft className="size-4" /> {isAffiliate ? "Affiliate Sitelere Dön" : <>Siteler&apos;e Dön</>}</Link>
      </Button>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
            <Badge variant="secondary">{channel.type === "smartstore" ? "SmartStore" : "WooCommerce"}</Badge>
            {isAffiliate && <Badge variant="outline">Affiliate</Badge>}
            {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
            <a href={channel.storeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:underline">{channel.storeUrl} <ExternalLink className="size-3" /></a>
          </div>
        </div>
        {isAffiliate ? (
          <Button size="sm" variant="outline" asChild><Link href="/affiliate/publications">Affiliate yayınları</Link></Button>
        ) : <div className="relative" onMouseEnter={() => setSyncHelpOpen(true)} onMouseLeave={() => setSyncHelpOpen(false)}
          onFocus={() => setSyncHelpOpen(true)} onBlur={() => setSyncHelpOpen(false)}
          onKeyDown={event => { if (event.key === "Escape") setSyncHelpOpen(false); }}
          tabIndex={syncingAll || orphanBusy ? 0 : undefined} aria-describedby={syncHelpOpen ? syncHelpId : undefined}>
          <Button size="sm" variant="outline" onClick={runSyncAll} disabled={syncingAll || orphanBusy} aria-describedby={syncHelpOpen ? syncHelpId : undefined}>
            {syncingAll ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
            Tüm Yayınları Yeniden Gönder
          </Button>
          {syncHelpOpen && <div id={syncHelpId} role="tooltip" className="absolute right-0 top-full z-50 w-80 max-w-[calc(100vw-2rem)] rounded-md border bg-popover p-3 text-sm text-popover-foreground shadow-md">
            <p className="font-medium">Değişiklik olmasa da kayıtlı yayınları bu siteye yeniden gönderir.</p>
            <p className="mt-2">Yayın ayarlarına göre fiyat/stok ve izin verilen bekleyen içerik güncellemeleri gönderilir. Sitedeki manuel fiyat/stok değişikliklerinin üzerine yazabilir.</p>
            <p className="mt-2"><strong>XML’i okumaz, feed kurallarını çalıştırmaz.</strong> Tedarikçi XML kotasını tüketmez; siteye istek gönderir.</p>
            <p className="mt-2 text-xs text-muted-foreground">Çok ürün varsa uzun sürebilir. Güncelleme Sırası sekmesinden izleyebilirsiniz. Kapatmak için Esc.</p>
          </div>}
        </div>}
      </div>

      <Tabs value={tab} onValueChange={value => { if (!orphanBusy) setTab(value); }}>
        <fieldset disabled={orphanBusy} className="min-w-0">
        {isAffiliate ? (
        <TabsList className="flex-wrap">
          <TabsTrigger value="categories">Kategoriler</TabsTrigger>
          <TabsTrigger value="pages">Sayfalar</TabsTrigger>
          <TabsTrigger value="blog">Yazılar</TabsTrigger>
          <TabsTrigger value="design">Tasarım</TabsTrigger>
          <TabsTrigger value="apiload">REST API</TabsTrigger>
          <TabsTrigger value="settings">Ayarlar</TabsTrigger>
          <TabsTrigger value="permissions">İzinler</TabsTrigger>
        </TabsList>
        ) : (
        <TabsList className="flex-wrap">
          <TabsTrigger value="products">Ürünler</TabsTrigger>
          <TabsTrigger value="orders">Siparişler</TabsTrigger>
          <TabsTrigger value="sync">Güncelleme Sırası</TabsTrigger>
          {channel.type === "woocommerce" && <>
            <TabsTrigger value="categories">Kategoriler</TabsTrigger>
            <TabsTrigger value="brands">Markalar</TabsTrigger>
            <TabsTrigger value="attributes">Nitelikler</TabsTrigger>
            <TabsTrigger value="pages">Sayfalar</TabsTrigger>
            <TabsTrigger value="blog">Yazılar</TabsTrigger>
            <TabsTrigger value="reconcile">Devralma</TabsTrigger>
            <TabsTrigger value="orphans">Bağlantısız Ürünler</TabsTrigger>
            <TabsTrigger value="design">Tasarım</TabsTrigger>
            <TabsTrigger value="apiload">REST API</TabsTrigger>
            <TabsTrigger value="feeds">XML Feedleri</TabsTrigger>
          </>}
          <TabsTrigger value="settings">Ayarlar</TabsTrigger>
          <TabsTrigger value="permissions">İzinler</TabsTrigger>
        </TabsList>
        )}
        </fieldset>
        <TabsContent value="products" className="pt-4"><ProductsTab channelId={channel.id} storeUrl={channel.storeUrl} freeShipThreshold={channel.settings?.freeShipping?.threshold ?? 0} /></TabsContent>
        <TabsContent value="orders" className="pt-4"><OrdersTab channelId={channel.id} isWoo={channel.type === "woocommerce"} /></TabsContent>
        <TabsContent value="sync" className="pt-4">
          <div className="space-y-4">
            <SyncBacklogCard channelId={channel.id} active={tab === "sync"} />
            <ForceSyncProgressPanel channelId={channel.id} />
            {channel.type === "woocommerce" && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                <p className="text-sm font-medium text-amber-900 dark:text-amber-200">Sitede silinmiş ürünleri temizle</p>
                <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300/80">
                  Ürünleri <strong>siteden manuel sildiysen</strong> ama PivoXML&apos;de hâlâ &quot;yayında&quot; görünüyorlarsa: sitedeki gerçek ürünler
                  okunur, sitede <strong>olmayanların</strong> bayat yayın kaydı düşürülür (İşlem Bekleyenler&apos;e döner). Sitedeki gerçek ürünlere ve
                  başka sitelere dokunulmaz; Woo&apos;dan silinmez.
                </p>
                <Button size="sm" variant="outline" onClick={runCleanup} disabled={cleaning || syncingAll} className="mt-2 border-amber-400 text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/40">
                  {cleaning ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
                  {cleaning ? "Denetleniyor…" : "Sitede silinmiş ürünleri denetle & temizle"}
                </Button>
              </div>
            )}
            <ChannelSyncFeed channelId={channel.id} />
          </div>
        </TabsContent>
        {channel.type === "woocommerce" && <>
          <TabsContent value="categories" className="pt-4"><CategoryManager channelId={channel.id} /></TabsContent>
          <TabsContent value="brands" className="pt-4"><BrandManager channelId={channel.id} /></TabsContent>
          <TabsContent value="attributes" className="pt-4"><AttributeManager channelId={channel.id} /></TabsContent>
          <TabsContent value="pages" className="pt-4"><PageManager channelId={channel.id} /></TabsContent>
          <TabsContent value="blog" className="pt-4"><BlogManager channelId={channel.id} /></TabsContent>
          <TabsContent value="reconcile" className="pt-4"><ReconcileTab channelId={channel.id} /></TabsContent>
          <TabsContent value="orphans" className="min-w-0 pt-4"><OrphanProductsTab channelId={channel.id} onOpenScan={() => setTab("reconcile")} onBusyChange={setOrphanBusy} /></TabsContent>
          <TabsContent value="design" className="pt-4"><DesignTab channelId={channel.id} /></TabsContent>
          <TabsContent value="apiload" className="pt-4"><WooApiUsagePanel channelId={channel.id} active={tab === "apiload"} /></TabsContent>
          <TabsContent value="feeds" className="pt-4">{tab === "feeds" && <FeedsTab channelId={channel.id} />}</TabsContent>
        </>}
        <TabsContent value="settings" className="pt-4"><SettingsTab channel={channel} /></TabsContent>
        <TabsContent value="permissions" className="pt-4"><PermissionsTab channel={channel} /></TabsContent>
      </Tabs>
    </div>
  );
}

const money = (v: string) => { const n = parseFloat(v); return isNaN(n) ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
type PFilters = { sku: string; status: string; stockStatus: string; minPrice: string; maxPrice: string };
const P_NF: PFilters = { sku: "", status: "", stockStatus: "", minPrice: "", maxPrice: "" };

function ProductsTab({ channelId, storeUrl, freeShipThreshold }: { channelId: string; storeUrl: string; freeShipThreshold: number }) {
  const [edit, setEdit] = React.useState<WooProduct | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<PFilters>(P_NF);
  const [df, setDf] = React.useState<PFilters>(P_NF);
  const router = useRouter();
  const [cur, setCur] = React.useState<{ code: string; symbol: string }>({ code: "", symbol: "" });
  const [margins, setMargins] = React.useState<Record<number, { marginType: string; marginValue: string | null }>>({});
  const [mscMap, setMscMap] = React.useState<Record<number, string>>({});
  const [cats, setCats] = React.useState<WooCat[]>([]);
  // Havuz maliyeti (SKU→net maliyet): görünen sayfanın SKU'ları havuzla eşleştirilir → Maliyet/Kâr/Marj kolonları.
  const [pool, setPool] = React.useState<Record<string, { costTry: number | null; feedName: string | null }>>({});
  React.useEffect(() => {
    getStoreCurrency(channelId).then(setCur); getProductMargins(channelId).then(setMargins);
    getProductMscMap(channelId).then(setMscMap); listWooCategories(channelId).then((r) => { if (r.ok) setCats(r.items ?? []); });
  }, [channelId]);
  // Bizden yayınlanmışsa MSC detayına git; değilse WooCommerce düzenle popup'ı.
  const openProduct = (p: WooProduct) => { const mscId = mscMap[p.id]; if (mscId) router.push(`/msc/${mscId}`); else setEdit(p); };
  const priceFmt = (v: string) => { const s = money(v); return s === "—" ? s : (cur.symbol ? `${s} ${cur.symbol}` : cur.code ? `${s} ${cur.code}` : s); };
  const adminBase = (storeUrl || "").replace(/\/+$/, "");

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await fetchSiteProductsPage(channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filters);
    if (!r.ok) { toast.error(r.error ?? "Yüklenemedi"); return { rows: [], total: 0 }; }
    const rows = r.rows ?? [];
    // Sayfadaki SKU'ları havuzla eşleştir (yerel DB — siteye ekstra istek yok).
    const skus = [...new Set(rows.map((p) => p.sku).filter(Boolean))];
    if (skus.length) fetchPoolCosts(skus).then((m) => setPool((prev) => ({ ...prev, ...m }))).catch(() => {});
    return { rows, total: r.total ?? 0 };
  }, [channelId, filters]);

  const columns = React.useMemo<ColumnDef<WooProduct, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => { const img = row.original.image; /* eslint-disable-next-line @next/next/no-img-element */ return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />; } },
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => <button type="button" className="block max-w-[240px] truncate text-left font-medium text-primary hover:underline" onClick={() => openProduct(row.original)} title={mscMap[row.original.id] ? "Bizden yayınlandı — MSC detayı" : "WooCommerce'de düzenle"}>{row.original.name || "—"}</button> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
    { accessorKey: "price", header: "Fiyat", cell: ({ row }) => {
      const price = Number(row.original.regularPrice || row.original.price);
      const free = freeShipThreshold > 0 && isFinite(price) && price >= freeShipThreshold;
      return (
        <div className="flex flex-col gap-0.5">
          <span className="tabular-nums whitespace-nowrap">{priceFmt(row.original.regularPrice || row.original.price)}</span>
          {free && <Badge variant="success" className="w-fit gap-1 px-1.5 py-0 text-[10px]" title={`≥ ${freeShipThreshold.toLocaleString("tr-TR")} ₺ → ücretsiz kargo`}>Ücretsiz Kargo</Badge>}
        </div>
      );
    } },
    { id: "cost", header: "Maliyet", enableSorting: false, cell: ({ row }) => {
      const m = row.original.sku ? pool[row.original.sku] : undefined;
      if (!m || m.costTry == null) return <span className="text-muted-foreground text-xs">havuzda yok</span>;
      return <span className="tabular-nums whitespace-nowrap" title={m.feedName ?? undefined}>₺{m.costTry.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</span>;
    } },
    { id: "profit", header: "Kâr", enableSorting: false, cell: ({ row }) => {
      const m = row.original.sku ? pool[row.original.sku] : undefined;
      const price = Number(row.original.regularPrice || row.original.price);
      if (!m || m.costTry == null || !isFinite(price) || price <= 0) return <span className="text-muted-foreground">—</span>;
      const k = price - m.costTry;
      return <span className={`tabular-nums font-semibold whitespace-nowrap ${k < 0 ? "text-destructive" : Math.abs(k) < 0.01 ? "text-amber-600" : "text-emerald-600"}`}>{k > 0 ? "+" : ""}₺{k.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</span>;
    } },
    { id: "curMargin", header: "Marj", enableSorting: false, cell: ({ row }) => {
      const m = row.original.sku ? pool[row.original.sku] : undefined;
      const price = Number(row.original.regularPrice || row.original.price);
      if (!m || m.costTry == null || m.costTry <= 0 || !isFinite(price) || price <= 0) return <span className="text-muted-foreground">—</span>;
      const pctv = ((price - m.costTry) / m.costTry) * 100;
      return <span className={`tabular-nums font-semibold ${pctv < 0 ? "text-destructive" : pctv < 10 ? "text-amber-600" : "text-emerald-600"}`}>%{pctv.toFixed(1)}</span>;
    } },
    { id: "margin", header: "Hedef Marj", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-emerald-600">{marginFmt(margins[row.original.id])}</span> },
    { id: "sales", header: "Satış", cell: ({ row }) => <span className="tabular-nums" title="Bugüne kadar satış adedi">{row.original.totalSales || 0}</span> },
    { id: "stock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.stock ?? <span className="text-muted-foreground">{row.original.stockStatus === "instock" ? "Var" : "Yok"}</span>}</span> },
    { id: "status", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.status === "publish" ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">{row.original.status}</Badge> },
  ], [adminBase, margins, cur, mscMap, pool, freeShipThreshold]);

  const rowActions = (p: WooProduct): RowAction[] => [
    { label: mscMap[p.id] ? "Ürün Detayı (bizde)" : "Düzenle", onClick: () => openProduct(p) },
    ...(p.permalink ? [{ label: "Sitede Gör", onClick: () => window.open(p.permalink, "_blank", "noopener") }] : []),
    ...(adminBase ? [{ label: "WordPress'te Düzenle", onClick: () => window.open(`${adminBase}/wp-admin/post.php?post=${p.id}&action=edit`, "_blank", "noopener") }] : []),
  ];

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>SKU</Label><Input value={df.sku} onChange={(e) => setDf((f) => ({ ...f, sku: e.target.value }))} /></div>
      <div className="space-y-1.5"><Label>Durum</Label><SearchSelect value={df.status} onChange={(v) => setDf((f) => ({ ...f, status: v }))} options={[{ value: "publish", label: "Yayında" }, { value: "draft", label: "Taslak" }, { value: "pending", label: "Beklemede" }, { value: "private", label: "Gizli" }]} /></div>
      <div className="space-y-1.5"><Label>Stok Durumu</Label><SearchSelect value={df.stockStatus} onChange={(v) => setDf((f) => ({ ...f, stockStatus: v }))} options={[{ value: "instock", label: "Stokta" }, { value: "outofstock", label: "Tükendi" }, { value: "onbackorder", label: "Ön sipariş" }]} /></div>
      <div className="space-y-1.5"><Label>Fiyat Aralığı</Label><div className="flex items-center gap-2"><Input type="number" placeholder="min" value={df.minPrice} onChange={(e) => setDf((f) => ({ ...f, minPrice: e.target.value }))} /><span className="text-muted-foreground">–</span><Input type="number" placeholder="max" value={df.maxPrice} onChange={(e) => setDf((f) => ({ ...f, maxPrice: e.target.value }))} /></div></div>
    </div>
  );
  const activeCount = Object.values(filters).filter((v) => v !== "").length;

  return (
    <div className="space-y-3">
      <DataGrid<WooProduct> columns={columns} fetcher={fetcher} getRowId={(p) => String(p.id)} searchPlaceholder="Üründe ara…" rowActions={rowActions}
        filtersSlot={filtersSlot} onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }} onClearFilters={() => { setDf(P_NF); setFilters(P_NF); setReloadKey((k) => k + 1); }}
        activeFilterCount={activeCount} reloadKey={reloadKey} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Ürünü Düzenle (WooCommerce)" className="max-w-lg">
        {edit && <EditProduct channelId={channelId} product={edit} cats={cats} onDone={() => { setEdit(null); setReloadKey((k) => k + 1); }} />}
      </Modal>
    </div>
  );
}

function EditProduct({ channelId, product, cats, onDone }: { channelId: string; product: WooProduct; cats: WooCat[]; onDone: () => void }) {
  const [name, setName] = React.useState(product.name);
  const [price, setPrice] = React.useState(product.regularPrice || product.price);
  const [sale, setSale] = React.useState(product.salePrice || "");
  const [stock, setStock] = React.useState(product.stock == null ? "" : String(product.stock));
  const [status, setStatus] = React.useState(product.status);
  const [catIds, setCatIds] = React.useState<number[]>(product.categoryIds);
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const r = await updateSiteProduct(channelId, product.id, {
      name, regular_price: price, sale_price: sale.trim(), status,
      stock_quantity: stock.trim() === "" ? undefined : Number(stock),
      categoryIds: catIds,
    });
    setSaving(false);
    if (r.ok) { toast.success("Ürün güncellendi"); onDone(); } else toast.error(r.error ?? "Güncellenemedi");
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5"><Label>Ürün Adı</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-1.5"><Label>Fiyat</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>İndirimli Fiyat</Label><Input type="number" step="0.01" value={sale} onChange={(e) => setSale(e.target.value)} placeholder="İndirim yoksa boş" /></div>
        <div className="space-y-1.5"><Label>Stok</Label><Input type="number" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Boş = yönetilmiyor" /></div>
      </div>
      <div className="space-y-1.5"><Label>Kategoriler</Label><MultiSelect name="prodCats" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={catIds.map(String)} placeholder="Kategori seç…" onChange={(v) => setCatIds(v.map(Number))} /></div>
      <div className="space-y-1.5"><Label>Durum</Label>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="publish">Yayında</option><option value="draft">Taslak</option><option value="pending">Beklemede</option><option value="private">Gizli</option>
        </select>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button variant="outline" onClick={onDone}>Vazgeç</Button>
        <Button disabled={saving} onClick={save}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
      </div>
    </div>
  );
}

const ORDER_STATUS: Record<string, string> = { pending: "Bekliyor", processing: "Hazırlanıyor", "on-hold": "Beklemede", completed: "Tamamlandı", cancelled: "İptal", refunded: "İade", failed: "Başarısız" };
type OFilters = { status: string; from: string; to: string };
const O_NF: OFilters = { status: "", from: "", to: "" };
function OrdersTab({ channelId, isWoo }: { channelId: string; isWoo: boolean }) {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<OFilters>(O_NF);
  const [df, setDf] = React.useState<OFilters>(O_NF);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await fetchSiteOrdersPage(channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filters);
    if (!r.ok) { toast.error(r.error ?? "Yüklenemedi"); return { rows: [], total: 0 }; }
    return { rows: r.rows ?? [], total: r.total ?? 0 };
  }, [channelId, filters]);

  const columns = React.useMemo<ColumnDef<WooOrder, unknown>[]>(() => [
    { accessorKey: "number", header: "Sipariş", cell: ({ row }) => row.original.origin === "SmartStore" ? <span className="font-medium">#{row.original.number}</span> : <Link href={`/channels/${channelId}/orders/${row.original.id}`} className="font-medium text-primary hover:underline">#{row.original.number}</Link> },
    { accessorKey: "customer", header: "Müşteri", enableSorting: false, cell: ({ row }) => <span className="max-w-[200px] truncate">{row.original.customer}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ row }) => <Badge variant={row.original.status === "completed" ? "success" : "secondary"}>{ORDER_STATUS[row.original.status] ?? row.original.status}</Badge> },
    { accessorKey: "total", header: "Tutar", cell: ({ row }) => <span className="tabular-nums whitespace-nowrap">{row.original.total} {row.original.currency}</span> },
    { accessorKey: "date", header: "Tarih", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.date ? new Date(row.original.date).toLocaleString("tr-TR") : "—"}</span> },
  ], [channelId]);

  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [newStatus, setNewStatus] = React.useState("processing");
  const [applying, setApplying] = React.useState(false);

  const DANGER_STATUS = new Set(["cancelled", "refunded", "failed"]);
  const applyStatus = async () => {
    if (DANGER_STATUS.has(newStatus) && !window.confirm(`${selIds.length} sipariş "${ORDER_STATUS[newStatus] ?? newStatus}" yapılacak. Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
    setApplying(true);
    const r = await bulkSetOrderStatus(channelId, selIds.map(Number), newStatus);
    setApplying(false);
    if (r.ok) {
      toast.success(`${selIds.length} sipariş "${ORDER_STATUS[newStatus] ?? newStatus}" yapıldı`);
      setStatusOpen(false); setReloadKey((k) => k + 1);
    } else toast.error(r.error ?? "Değiştirilemedi");
  };

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Durum</Label><SearchSelect value={df.status} onChange={(v) => setDf((f) => ({ ...f, status: v }))} options={Object.entries(ORDER_STATUS).map(([value, label]) => ({ value, label }))} /></div>
      <div className="space-y-1.5"><Label>Tarih Aralığı</Label><div className="flex items-center gap-2"><Input type="date" value={df.from} onChange={(e) => setDf((f) => ({ ...f, from: e.target.value }))} /><span className="text-muted-foreground">–</span><Input type="date" value={df.to} onChange={(e) => setDf((f) => ({ ...f, to: e.target.value }))} /></div></div>
    </div>
  );
  const activeCount = (filters.status ? 1 : 0) + (filters.from || filters.to ? 1 : 0);

  return (
    <div>
      {isWoo && <WooWebhookCard channelId={channelId} />}
      {!isWoo && <p className="mb-3 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">SmartStore siparişleri salt-okunurdur; toplu durum değiştirme yalnız WooCommerce&apos;de kullanılabilir.</p>}
      {isWoo && selIds.length > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
          <span className="text-sm text-muted-foreground">{selIds.length} sipariş seçili</span>
          <Button size="sm" onClick={() => setStatusOpen(true)}>Durumu Değiştir</Button>
        </div>
      )}
      <DataGrid
        columns={columns} fetcher={fetcher} getRowId={(o) => String(o.id)} reloadKey={reloadKey}
        enableSelection={isWoo} onSelectionChange={setSelIds} searchPlaceholder="Sipariş/müşteri ara…"
        defaultSort={[{ id: "date", desc: true }]} filtersSlot={filtersSlot} activeFilterCount={activeCount}
        onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }}
        onClearFilters={() => { setDf(O_NF); setFilters(O_NF); setReloadKey((k) => k + 1); }}
      />
      <Modal open={statusOpen} onClose={() => setStatusOpen(false)} title="Toplu Durum Değiştir" className="max-w-md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{selIds.length} sipariş için yeni durum seçin.</p>
          <div className="space-y-1.5">
            <Label>Yeni Durum</Label>
            <select className={sel} value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              {Object.entries(ORDER_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setStatusOpen(false)}>Vazgeç</Button>
            <Button disabled={applying} onClick={applyStatus}>{applying ? "Uygulanıyor…" : "Uygula"}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SettingsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [batchSize, setBatchSize] = React.useState(String(channel.settings?.sync?.batchSize ?? 100));
  const [maxPerMin, setMaxPerMin] = React.useState(String(channel.settings?.sync?.maxPerMin ?? 0));
  const [savingSync, setSavingSync] = React.useState(false);
  const saveSync = async () => {
    setSavingSync(true);
    const r = await setSiteSyncConfig(channel.id, Number(batchSize), Number(maxPerMin));
    setSavingSync(false);
    if (r.ok) { toast.success("Senkron ayarları kaydedildi"); router.refresh(); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  return (
    <Card>
      <CardContent className="max-w-2xl space-y-6 pt-6">
        <ChannelForm channel={channel} onDone={() => router.refresh()} />
        <ChannelLogoSettings id={channel.id} name={channel.name} type={channel.type} initialLogo={channel.settings?.panelIdentity?.logoUrl} />
        {channel.type === "woocommerce" && (
          <div className="border-t pt-5">
            <p className="text-sm font-medium">Senkron Performansı</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Fiyat/stok güncellemeleri tek tek yerine <strong>toplu (batch)</strong> gönderilir → siteye giden istek sayısı ~100 kat azalır, site daha az yorulur.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="text-muted-foreground">Batch boyutu (ürün/istek, 1–100)</span>
                <Input type="number" min={1} max={100} value={batchSize} onChange={(e) => setBatchSize(e.target.value)} className="mt-1" />
              </label>
              <label className="block text-xs">
                <span className="text-muted-foreground">Dakikada en fazla ürün (0 = sınırsız)</span>
                <Input type="number" min={0} value={maxPerMin} onChange={(e) => setMaxPerMin(e.target.value)} className="mt-1" />
              </label>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">Site zorlanıyorsa &quot;dakikada en fazla ürün&quot;ü düşürün (ör. 600). Varsayılan: batch 100, hız sınırsız.</p>
            <Button type="button" onClick={saveSync} disabled={savingSync} className="mt-3">{savingSync ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
        )}
        {channel.type === "woocommerce" && <PivoseoCard channelId={channel.id} />}
        {channel.type === "woocommerce" && <PluginModulesCard channelId={channel.id} />}
      </CardContent>
    </Card>
  );
}

function PermissionsTab({ channel }: { channel: ChannelRow }) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(channelOrdersEnabled(channel));
  const [saving, setSaving] = React.useState(false);
  const [seo, setSeo] = React.useState<"rankmath" | "seopress" | "pivomart" | "none">(channel.settings?.seo?.plugin ?? "none");
  const [seoSaving, setSeoSaving] = React.useState(false);
  const [ixKey, setIxKey] = React.useState(channel.settings?.indexnow?.key ?? "");
  const [ixHost, setIxHost] = React.useState("");
  const [ixSaving, setIxSaving] = React.useState(false);

  React.useEffect(() => { getIndexNowInfo(channel.id).then((r) => { setIxKey(r.key ?? ""); setIxHost(r.host); }); }, [channel.id]);

  const saveIx = async () => {
    setIxSaving(true);
    const r = await saveIndexNowKey(channel.id, ixKey.trim());
    setIxSaving(false);
    if (r.ok) { setIxKey(r.key ?? ""); toast.success("IndexNow anahtarı kaydedildi"); }
    else toast.error(r.error ?? "Kaydedilemedi");
  };
  const genIx = () => setIxKey(Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""));

  const toggle = async (v: boolean) => {
    setEnabled(v); setSaving(true);
    const r = await setSiteOrdersEnabled(channel.id, v);
    setSaving(false);
    if (r.ok) { toast.success(v ? "Siparişler bu site için açıldı" : "Siparişler bu site için kapatıldı"); router.refresh(); }
    else { setEnabled(!v); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  const changeSeo = async (v: "rankmath" | "seopress" | "pivomart" | "none") => {
    const prev = seo; setSeo(v); setSeoSaving(true);
    const r = await setSiteSeoPlugin(channel.id, v);
    setSeoSaving(false);
    if (r.ok) { toast.success("SEO eklentisi kaydedildi"); router.refresh(); }
    else { setSeo(prev); toast.error(r.error ?? "Kaydedilemedi"); }
  };

  return (
    <Card>
      <CardContent className="max-w-2xl divide-y pt-2">
        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-medium">Siparişleri çek</p>
            <p className="text-xs text-muted-foreground">Kapalıysa bu site, toplu Siparişler ekranında çekilmez.</p>
          </div>
          <Switch checked={enabled} disabled={saving} onCheckedChange={toggle} />
        </div>
        {channel.type === "woocommerce" && (
          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium">SEO Eklentisi</p>
              <p className="text-xs text-muted-foreground">Seçiliyse ürün yayınlarken meta başlık/açıklama/odak kelime bu eklentiye yazılır.</p>
            </div>
            <select className={sel} style={{ maxWidth: 200 }} value={seo} disabled={seoSaving}
              onChange={(e) => changeSeo(e.target.value as "rankmath" | "seopress" | "pivomart" | "none")}>
              <option value="none">Yok</option>
              <option value="rankmath">Rank Math</option>
              <option value="seopress">SEOPress</option>
              <option value="pivomart">Pivomart (dahili SEO, eklentisiz)</option>
            </select>
          </div>
        )}
        <div className="py-4">
          <p className="text-sm font-medium">IndexNow (Hızlı İndeksleme)</p>
          <p className="text-xs text-muted-foreground">Bu sitede yayınlanan içerikleri Bing/Yandex&apos;e anında bildirir. Anahtar bu siteye özeldir.</p>
          <div className="mt-2 flex gap-2">
            <Input value={ixKey} onChange={(e) => setIxKey(e.target.value.replace(/[^a-zA-Z0-9-]/g, ""))} placeholder="Anahtar (yoksa Üret'e basın)" autoComplete="off" className="font-mono text-xs" />
            <Button type="button" variant="outline" onClick={genIx}>Üret</Button>
            <Button type="button" onClick={saveIx} disabled={ixSaving || !ixKey.trim()}>{ixSaving ? "Kaydediliyor…" : "Kaydet"}</Button>
          </div>
          {ixKey.trim() && ixHost && (
            <p className="mt-2 text-xs text-muted-foreground">
              Bu dosyayı sitenin köküne yükleyin (içeriği yalnızca anahtarın kendisi olsun):{" "}
              <code className="rounded bg-muted px-1">{`https://${ixHost}/${ixKey.trim()}.txt`}</code>
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
