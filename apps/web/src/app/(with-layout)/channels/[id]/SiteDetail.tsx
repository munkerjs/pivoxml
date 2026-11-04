"use client";
// Site detayı: üstte site kimliği + "Güncelle" (sitedeki canlı listeleri bir kez yeniden çeker) ve "Tüm Yayınları
// Yeniden Gönder"; solda gruplu dikey bölüm menüsü (mobilde açılır seçim), sağda seçili bölüm.
// URL sözleşmesi: ?tab=<anahtar> (siteTabs.ts) — derin bağlantılar korunur; Tasarım alt sekmesi ?sub=<anahtar>.
// Bölümler İLK açıldıklarında yüklenir (önceden tüm sekmeler sayfa açılışında siteye istek atıyordu) ve sonra bağlı
// kalır (filtre/sayfa durumu kaybolmaz). Canlı listeler önbellekten gelir (SiteCacheContext / siteCacheActions).
import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Activity, ArrowLeft, BadgeCheck, Bell, ExternalLink, FileText, FolderTree, GitMerge, ListRestart, Loader2, Newspaper,
  Package, Palette, RefreshCw, Rss, Settings, ShieldCheck, ShoppingCart, SlidersHorizontal, Unlink, type LucideIcon,
} from "lucide-react";
import type { ChannelRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { WooApiUsagePanel } from "./WooApiUsagePanel";
import { DesignTab, type DesignSubKey } from "./DesignTab";
import { CategoryManager, BrandManager, AttributeManager } from "./taxonomy/TaxonomyManagers";
import { BlogManager } from "./blog/BlogManager";
import { PageManager } from "./pages/PageManager";
import { ReconcileTab } from "./ReconcileTab";
import { OrphanProductsTab } from "./OrphanProductsTab";
import { FeedsTab } from "./FeedsTab";
import { ProductsTab } from "./ProductsTab";
import { OrdersTab } from "./OrdersTab";
import { PushTab } from "./PushTab";
import { SyncTab } from "./SyncTab";
import { SettingsTab, PermissionsTab } from "./SettingsTabs";
import { SiteNav } from "./SiteNav";
import { SiteCacheProvider, SiteRefreshButton, SiteRefreshPanel } from "./SiteCacheContext";
import { forceSyncChannelPublished } from "./actions";
import { confirmDialog } from "@/lib/confirm";
import { resolveSiteTab, siteTabDef, siteTabGroups, type SiteTabKey } from "./siteTabs";

const TAB_ICON: Record<SiteTabKey, LucideIcon> = {
  products: Package, orders: ShoppingCart, sync: ListRestart, categories: FolderTree, brands: BadgeCheck,
  attributes: SlidersHorizontal, pages: FileText, blog: Newspaper, reconcile: GitMerge, orphans: Unlink,
  design: Palette, apiload: Activity, feeds: Rss, settings: Settings, permissions: ShieldCheck, push: Bell,
};

export function SiteDetail({ channel }: { channel: ChannelRow }) {
  // Affiliate sitesi (purpose="affiliate"): e-ticaret sekmeleri (ürün/sipariş/senkron/devralma/feed/marka) yok.
  const isAffiliate = channel.purpose === "affiliate";
  const isWoo = channel.type === "woocommerce";
  const groups = React.useMemo(() => siteTabGroups(channel), [channel]);
  const sp = useSearchParams();
  const pathname = usePathname();
  const tab = resolveSiteTab(sp.get("tab"), channel);
  const sub = sp.get("sub");

  const hrefFor = React.useCallback((key: string, extra?: Record<string, string>) => {
    const u = new URLSearchParams(sp.toString());
    u.set("tab", key);
    if (key !== "design") u.delete("sub");
    for (const [k, v] of Object.entries(extra ?? {})) u.set(k, v);
    return `${pathname}?${u.toString()}`;
  }, [sp, pathname]);
  // Sayfayı sunucudan yeniden çizmeden URL'i güncelle (Next useSearchParams pushState'i izler → geri tuşu çalışır).
  const go = React.useCallback((key: string, extra?: Record<string, string>) => {
    window.history.pushState(null, "", hrefFor(key, extra));
  }, [hrefFor]);

  const [orphanBusy, setOrphanBusy] = React.useState(false);
  // Ziyaret edilen bölümler bağlı kalır; hiç açılmayan bölüm siteye istek atmaz.
  const [visited, setVisited] = React.useState<Set<SiteTabKey>>(() => new Set([tab]));
  React.useEffect(() => { setVisited((v) => (v.has(tab) ? v : new Set(v).add(tab))); }, [tab]);
  const changeTab = (key: string) => { if (!orphanBusy && key !== tab) go(key); };

  const [syncingAll, setSyncingAll] = React.useState(false);
  const [syncHelpOpen, setSyncHelpOpen] = React.useState(false);
  const syncHelpId = React.useId();
  const runSyncAll = async () => {
    if (!(await confirmDialog({
      title: `${channel.name}: tüm yayınları yeniden gönder`,
      text: "Yalnız bu sitedeki bağlı yayınlar, PivoXML’de kayıtlı fiyat/stok ve yayın ayarlarıyla değişiklik olmasa da yeniden senkronlanır. İzin verilen bekleyen içerik güncellemeleri de gönderilebilir. Tedarikçi XML’i okunmaz; feed kuralları yeniden çalıştırılmaz. Sitede elle değiştirdiğiniz fiyat/stok, senkronu açıksa paneldeki değerlerle değişebilir. İşlem siteye çok sayıda istek gönderebilir ve uzun sürebilir. İlerlemeyi Güncelleme Sırası bölümünden izleyebilirsiniz. Başlatılsın mı?",
      confirmText: "Evet, başlat",
    }))) return;
    setSyncingAll(true);
    try {
      const r = await forceSyncChannelPublished(channel.id);
      if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
      if (r.count === 0) { toast.info("Bu sitede yayında ürün yok."); return; }
      go("sync"); // canlı ilerleme panelini göster
      if (r.alreadyRunning) toast.info("Zaten çalışan bir toplu senkron var — canlı ilerlemeyi Güncelleme Sırası'nda izleyebilirsin.");
      else toast.success(`${r.count} ürün yeniden gönderilmeye başlandı — canlı ilerleme Güncelleme Sırası'nda.`);
    } catch { toast.error("Başlatılamadı — bağlantı hatası."); }
    finally { setSyncingAll(false); }
  };

  const navGroups = groups.map((g) => ({ label: g.label, items: g.items.map((i) => ({ key: i.key, label: i.label, icon: TAB_ICON[i.key], hint: i.description })) }));
  const def = siteTabDef(tab);
  const show = (k: SiteTabKey) => visited.has(k) && groups.some((g) => g.items.some((i) => i.key === k));
  const panel = (k: SiteTabKey, node: React.ReactNode, className?: string) => show(k) && (
    <div key={k} id={`site-panel-${k}`} hidden={tab !== k} className={className}>{node}</div>
  );

  return (
    <SiteCacheProvider channelId={channel.id}>
      {/* Site detayına özel genişlik: en çok 1400 px, ortalı (panelin diğer sayfaları etkilenmez). */}
      <div className="mx-auto w-full min-w-0 max-w-[1400px]">
        <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
          <Link href={isAffiliate ? "/affiliate/sites" : "/channels"} aria-disabled={orphanBusy} onClick={event => { if (orphanBusy) event.preventDefault(); }}><ArrowLeft className="size-4" /> {isAffiliate ? "Affiliate Sitelere Dön" : <>Siteler&apos;e Dön</>}</Link>
        </Button>
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">{channel.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="secondary">{channel.type === "smartstore" ? "SmartStore" : "WooCommerce"}</Badge>
              {isAffiliate && <Badge variant="outline">Affiliate</Badge>}
              {channel.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
              <a href={channel.storeUrl} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 break-all font-mono text-xs text-muted-foreground hover:underline">{channel.storeUrl} <ExternalLink className="size-3 shrink-0" /></a>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <SiteRefreshButton />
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
                <p className="mt-2 text-xs text-muted-foreground">Çok ürün varsa uzun sürebilir. Güncelleme Sırası bölümünden izleyebilirsiniz. Kapatmak için Esc.</p>
              </div>}
            </div>}
          </div>
        </header>

        <SiteRefreshPanel />

        <div className="md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-6">
          <SiteNav className="mb-4 md:sticky md:top-4 md:mb-0" groups={navGroups} value={tab} onChange={changeTab} hrefFor={(k) => hrefFor(k)}
            ariaLabel="Site bölümleri" disabled={orphanBusy} mobileLabel="Site bölümü" />

          <section className="min-w-0" aria-labelledby="site-section-title">
            <div className="mb-4 border-b pb-3">
              <h2 id="site-section-title" className="text-lg font-semibold">{def.label}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{def.description}</p>
            </div>
            {panel("products", <ProductsTab channelId={channel.id} storeUrl={channel.storeUrl} freeShipThreshold={channel.settings?.freeShipping?.threshold ?? 0} isWoo={isWoo} />)}
            {panel("orders", <OrdersTab channelId={channel.id} isWoo={isWoo} />)}
            {panel("push", <PushTab channelId={channel.id} />)}
            {panel("sync", <SyncTab channelId={channel.id} channelName={channel.name} isWoo={isWoo} active={tab === "sync"} syncingAll={syncingAll} />)}
            {panel("categories", <CategoryManager channelId={channel.id} />)}
            {panel("brands", <BrandManager channelId={channel.id} />)}
            {panel("attributes", <AttributeManager channelId={channel.id} />)}
            {panel("pages", <PageManager channelId={channel.id} />)}
            {panel("blog", <BlogManager channelId={channel.id} />)}
            {panel("reconcile", <ReconcileTab channelId={channel.id} />)}
            {panel("orphans", <OrphanProductsTab channelId={channel.id} onOpenScan={() => go("reconcile")} onBusyChange={setOrphanBusy} />, "min-w-0")}
            {panel("design", <DesignTab channelId={channel.id} isAffiliate={isAffiliate} sub={sub}
              onSubChange={(k: DesignSubKey) => go("design", { sub: k })} hrefForSub={(k) => hrefFor("design", { sub: k })} />)}
            {panel("apiload", <WooApiUsagePanel channelId={channel.id} active={tab === "apiload"} />)}
            {tab === "feeds" && panel("feeds", <FeedsTab channelId={channel.id} />)}
            {panel("settings", <SettingsTab channel={channel} />)}
            {panel("permissions", <PermissionsTab channel={channel} />)}
          </section>
        </div>
      </div>
    </SiteCacheProvider>
  );
}
