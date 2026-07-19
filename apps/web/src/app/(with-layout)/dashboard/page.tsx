import Link from "next/link";
import { auth } from "@/auth";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import {
  listSuppliersPage, listFeedsPage, getAllFeedProductTabCounts, listMasterStockCardsPage,
  listChannelsPage, listMyNotifications, aiUsageDailyForTenant, aiCostByModelForTenant,
  mscFinanceSummary, mscCountBySupplier, productRegistrationDailyForTenant, channelDashboardStats,
  getTenantPortalAccess, getShopDashboardStats,
  type AiDailyPoint, type AiCostByModel, type MscFinanceSummary, type ProductRegPoint, type ChannelDashboardStats, type ShopDashboardStats,
} from "@velocity/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getTenantSubscriptionState } from "@/lib/subscription";
import { SubscriptionCard } from "./SubscriptionCard";
import { timeAgo } from "@/lib/feeds/format";
import { ProductLogChart, PipelineDonut, ByModelBars } from "./DashboardCharts";
import {
  Truck, CloudDownload, PackageSearch, PackageCheck, ShoppingCart, Store, Radar,
  ArrowRight, Bell, ClipboardList, SlidersHorizontal, Bot, Activity,
  TrendingUp, Wallet, Percent, Boxes, AlertTriangle, Rocket,
  ShoppingBag, PackagePlus, Link2, RefreshCw, Globe, Inbox, ClipboardCheck, Compass,
} from "lucide-react";

const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const CHANNEL_TYPE_LABEL: Record<string, string> = { woocommerce: "WooCommerce", smartstore: "SmartStore", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11" };
const fmtTRY = (n: number) => "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 0 });

export const dynamic = "force-dynamic";

type Membership = { tenantSlug: string; role: string };

const DOT: Record<string, string> = { info: "bg-sky-500", success: "bg-emerald-500", warning: "bg-amber-500", error: "bg-destructive" };

export const metadata = { title: "Panel" };

export default async function DashboardPage() {
  const [session, tid, uid, subState] = await Promise.all([auth(), currentTenantId(), currentUserId(), getTenantSubscriptionState()]);
  const active = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships ?? [])[0];

  let nSup = 0, nFeed = 0, nPool = 0, nPending = 0, nPublished = 0, nChan = 0;
  let notifs: Awaited<ReturnType<typeof listMyNotifications>> = [];
  let aiDaily: AiDailyPoint[] = [], aiByModel: AiCostByModel[] = [];
  let fin: MscFinanceSummary = { publishedCount: 0, potentialProfitTRY: 0, stockCostTRY: 0, stockSaleValueTRY: 0, avgMarginPct: 0, totalStockUnits: 0, lowStockCount: 0 };
  let bySupplier: { name: string; count: number }[] = [];
  let prodLog: ProductRegPoint[] = [];
  let ch: ChannelDashboardStats = { siteCount: 0, marketplaceCount: 0, byType: [], sitePublished: 0, marketplacePublished: 0, manualCount: 0, adoptedCount: 0, syncEvents7d: 0 };
  let portalEnabled = false;
  let shop: ShopDashboardStats = { shopCount: 0, activeShops: 0, pendingReview: 0, pendingOrders: 0 };
  if (tid) {
    const [sup, feed, pool, pend, pub, chan, ns, ad, am, fs, bs, fa, cds, pa] = await Promise.all([
      listSuppliersPage(tid, { pageIndex: 0, pageSize: 1 }),
      listFeedsPage(tid, { pageIndex: 0, pageSize: 1 }),
      getAllFeedProductTabCounts(tid),
      listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "no" } }),
      listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "yes" } }),
      listChannelsPage(tid, { pageIndex: 0, pageSize: 1 }),
      uid ? listMyNotifications(tid, uid, 6) : Promise.resolve([]),
      aiUsageDailyForTenant(tid, 30),
      aiCostByModelForTenant(tid),
      mscFinanceSummary(tid),
      mscCountBySupplier(tid),
      productRegistrationDailyForTenant(tid, 30),
      channelDashboardStats(tid),
      getTenantPortalAccess(tid),
    ]);
    nSup = sup.total; nFeed = feed.total; nPool = pool.all; nPending = pend.total; nPublished = pub.total; nChan = chan.total; notifs = ns;
    aiDaily = ad; aiByModel = am; fin = fs; bySupplier = bs; prodLog = fa; ch = cds;
    portalEnabled = pa.enabled;
    if (portalEnabled) shop = await getShopDashboardStats(tid).catch(() => shop);
  }
  const aiCost30 = aiDaily.reduce((s, d) => s + d.costUsd, 0);

  const finance = [
    { label: "Potansiyel Kâr", value: fmtTRY(fin.potentialProfitTRY), icon: TrendingUp, hint: "Her üründen 1 adet satışında", accent: "text-emerald-600" },
    { label: "Satışa Çıkarılan", value: nPublished.toLocaleString("tr-TR"), icon: Rocket, hint: "Kanalda yayında ürün adedi", href: "/msc/sold" },
    { label: "Toplam Stok Maliyeti", value: fmtTRY(fin.stockCostTRY), icon: Wallet, hint: "Envantere bağlı sermaye" },
    { label: "Ortalama Kâr Marjı", value: fin.avgMarginPct.toFixed(1) + "%", icon: Percent, hint: "Ağırlıklı net marj" },
    { label: "Toplam Stok Adedi", value: fin.totalStockUnits.toLocaleString("tr-TR"), icon: Boxes, hint: "Yayındaki toplam stok" },
    { label: "Düşük Stok", value: fin.lowStockCount.toLocaleString("tr-TR"), icon: AlertTriangle, hint: "Min. stok altındaki ürün", accent: fin.lowStockCount > 0 ? "text-amber-600" : undefined, href: "/msc/sold" },
  ];

  const stats = [
    { label: "Tedarikçiler", value: nSup, icon: Truck, href: "/suppliers" },
    { label: "Tedarikçi Feed'leri", value: nFeed, icon: CloudDownload, href: "/feeds" },
    { label: "Bağlı Siteler", value: ch.siteCount, icon: Store, href: "/channels" },
    { label: "AI Maliyeti (30g)", value: "$" + aiCost30.toFixed(2), icon: Bot, href: "/tools/ai" },
  ];
  void nChan;

  const pipeline = [
    { label: "Bekleme Havuzu", value: nPool, icon: PackageSearch, href: "/feeds/products", desc: "Tedarikçiden gelen ham ürünler" },
    { label: "İşlem Bekleyenler", value: nPending, icon: PackageCheck, href: "/msc", desc: "Karta çevrildi, yayına hazırlanıyor" },
    { label: "Yayınlanan", value: nPublished, icon: ShoppingCart, href: "/msc/sold", desc: "Sitelerde satışta" },
  ];

  // Kanallar & yayın dağılımı (siteler + pazaryerleri + manuel/devralma)
  const channelCards = [
    { label: "Bağlı Siteler", value: ch.siteCount.toLocaleString("tr-TR"), icon: Store, hint: "WooCommerce / SmartStore", href: "/channels" },
    { label: "Pazaryerleri", value: ch.marketplaceCount.toLocaleString("tr-TR"), icon: ShoppingBag, hint: "Trendyol / Hepsiburada / N11", href: "/marketplaces" },
    { label: "Manuel Ürünler", value: ch.manualCount.toLocaleString("tr-TR"), icon: PackagePlus, hint: "Feed'siz yayınlı kartlar", href: "/msc/manual" },
    { label: "Devralınan Ürünler", value: ch.adoptedCount.toLocaleString("tr-TR"), icon: Link2, hint: "Mağaza devralmayla bağlanan" },
    { label: "Sitede Yayında", value: ch.sitePublished.toLocaleString("tr-TR"), icon: Globe, hint: "Site kanallarında yayında ürün", href: "/msc/sold" },
    { label: "Pazaryerinde Yayında", value: ch.marketplacePublished.toLocaleString("tr-TR"), icon: ShoppingCart, hint: "Pazaryerlerinde yayında ürün", href: "/marketplaces" },
    { label: "Senkron Olayı (7g)", value: ch.syncEvents7d.toLocaleString("tr-TR"), icon: RefreshCw, hint: "Fiyat/stok/yayın gönderimi" },
  ];

  const quick = [
    { label: "Tedarikçi Feedleri", href: "/feeds", icon: CloudDownload },
    { label: "Ürün Havuzu", href: "/feeds/products", icon: PackageSearch },
    { label: "Fiyat Kuralları", href: "/pricing-rules", icon: SlidersHorizontal },
    { label: "Rakip Fiyat Takibi", href: "/pricing-rules/competitors", icon: Radar },
    { label: "Siteler", href: "/channels", icon: Store },
    { label: "Siparişler", href: "/channels/orders", icon: ClipboardList },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Kontrol Paneli</h2>
        <p className="text-muted-foreground">{active?.tenantSlug ? `${active.tenantSlug} · ${active.role}` : "Velocity paneline hoş geldiniz."}</p>
      </div>

      {subState && <SubscriptionCard state={subState} />}

      {/* Dükkanlar — yalnız Dükkân Portalı aktifse. Bekleyen inceleme/sipariş sayıları vurgulu. */}
      {portalEnabled && (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-muted-foreground">Dükkanlar</h3>
            <Link href="/suppliers/shops" className="text-xs text-primary hover:underline">Tüm Dükkânlar</Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Dükkân Sayısı", value: shop.shopCount as number | null, sub: `${shop.activeShops} aktif`, icon: Store, href: "/suppliers/shops", alert: false },
              { label: "İncelenecek Ürün", value: shop.pendingReview as number | null, sub: "Dükkânlardan gelen, onay bekliyor", icon: Inbox, href: "/suppliers/review", alert: shop.pendingReview > 0 },
              { label: "Bekleyen Sipariş", value: shop.pendingOrders as number | null, sub: "Dükkâna gönderilen, onay bekliyor", icon: ClipboardCheck, href: "/suppliers/shop-orders", alert: shop.pendingOrders > 0 },
              { label: "Keşfet", value: null as number | null, sub: "Dükkânlar-arası ürün pazarı", icon: Compass, href: "/suppliers/discover", alert: false },
            ].map((c) => {
              const Icon = c.icon;
              return (
                <Link key={c.label} href={c.href}>
                  <Card className={`h-full transition-colors hover:border-primary/50 ${c.alert ? "border-amber-500/50 bg-amber-500/[0.04]" : ""}`}>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground">{c.label}</CardTitle>
                      <Icon className={`size-4 ${c.alert ? "text-amber-600" : "text-muted-foreground"}`} />
                    </CardHeader>
                    <CardContent>
                      {c.value !== null
                        ? <div className={`text-xl font-bold ${c.alert ? "text-amber-600" : ""}`}>{c.value.toLocaleString("tr-TR")}</div>
                        : <div className="text-xl font-bold text-primary">Aç →</div>}
                      <div className="mt-0.5 text-[11px] text-muted-foreground">{c.sub}</div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Özet metrikler */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} href={s.href}>
              <Card className="transition-colors hover:border-primary/50">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">{s.label}</CardTitle>
                  <Icon className="size-4 text-muted-foreground" />
                </CardHeader>
                <CardContent><div className="text-2xl font-bold">{s.value}</div></CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Finansal özet */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Finansal Özet</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {finance.map((f) => {
            const Icon = f.icon;
            const inner = (
              <Card className={f.href ? "h-full transition-colors hover:border-primary/50" : "h-full"}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                  <CardTitle className="text-xs font-medium text-muted-foreground">{f.label}</CardTitle>
                  <Icon className="size-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className={`text-xl font-bold ${f.accent ?? ""}`}>{f.value}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{f.hint}</div>
                </CardContent>
              </Card>
            );
            return f.href ? <Link key={f.label} href={f.href}>{inner}</Link> : <div key={f.label}>{inner}</div>;
          })}
        </div>
      </div>

      {/* Ürün hattı */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Ürün Hattı</h3>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
          {pipeline.map((p, i) => {
            const Icon = p.icon;
            return (
              <div key={p.label} className="flex flex-1 items-center gap-2">
                <Link href={p.href} className="flex-1">
                  <Card className="h-full transition-colors hover:border-primary/50">
                    <CardContent className="p-4">
                      <div className="mb-1 flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4" /> {p.label}</div>
                      <div className="text-2xl font-bold">{p.value}</div>
                      <div className="mt-1 text-xs text-muted-foreground">{p.desc}</div>
                    </CardContent>
                  </Card>
                </Link>
                {i < pipeline.length - 1 && <ArrowRight className="hidden size-5 shrink-0 text-muted-foreground sm:block" />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Kanallar & Yayın Dağılımı */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-muted-foreground">Kanallar &amp; Yayın Dağılımı</h3>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
            {channelCards.map((c) => {
              const Icon = c.icon;
              const inner = (
                <Card className={c.href ? "h-full transition-colors hover:border-primary/50" : "h-full"}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                    <CardTitle className="text-xs font-medium text-muted-foreground">{c.label}</CardTitle>
                    <Icon className="size-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-xl font-bold">{c.value}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">{c.hint}</div>
                  </CardContent>
                </Card>
              );
              return c.href ? <Link key={c.label} href={c.href}>{inner}</Link> : <div key={c.label}>{inner}</div>;
            })}
          </div>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Kanal Tipi Dağılımı</CardTitle></CardHeader>
            <CardContent>
              {ch.byType.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Henüz kanal bağlanmadı.</p>
              ) : (
                <PipelineDonut segments={ch.byType.map((t, i) => ({ label: CHANNEL_TYPE_LABEL[t.type] ?? t.type, value: t.count, color: CHART_COLORS[i % CHART_COLORS.length] }))} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Grafikler */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Activity className="size-4" /> Kayıtlı Ürün Logları (30 gün)</CardTitle>
            <Link href="/feeds/products" className="text-xs text-primary hover:underline">Ürün Havuzu</Link>
          </CardHeader>
          <CardContent><ProductLogChart points={prodLog} days={30} /></CardContent>
        </Card>
        {/* Model bazında AI */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Model Bazında AI Harcaması</CardTitle></CardHeader>
          <CardContent><ByModelBars rows={aiByModel} /></CardContent>
        </Card>
      </div>

      {/* Dağılım donutları */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Ürün Hattı Dağılımı</CardTitle></CardHeader>
          <CardContent>
            <PipelineDonut segments={[
              { label: "Bekleme Havuzu", value: nPool, color: "var(--chart-1)" },
              { label: "İşlem Bekleyen", value: nPending, color: "var(--chart-4)" },
              { label: "Yayında", value: nPublished, color: "var(--chart-2)" },
            ]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Tedarikçi Bazlı Dağılım <span className="text-xs font-normal text-muted-foreground">(yayındaki ürünler)</span></CardTitle></CardHeader>
          <CardContent>
            <PipelineDonut segments={bySupplier.map((s, i) => ({ label: s.name, value: s.count, color: CHART_COLORS[i % CHART_COLORS.length] }))} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Son bildirimler */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Bell className="size-4" /> Son Bildirimler</CardTitle>
            <Link href="/notifications" className="text-xs text-primary hover:underline">Tümü</Link>
          </CardHeader>
          <CardContent className="px-0">
            {notifs.length === 0 ? (
              <p className="px-6 py-6 text-center text-sm text-muted-foreground">Bildirim yok.</p>
            ) : (
              <div className="divide-y">
                {notifs.map((n) => (
                  <div key={n.id} className="flex items-start gap-2.5 px-6 py-2.5">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[n.level] ?? DOT.info}`} />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm ${n.read ? "font-medium" : "font-semibold"}`}>{n.title}</p>
                      {n.body && <p className="line-clamp-1 text-xs text-muted-foreground">{n.body}</p>}
                      <p className="text-[11px] text-muted-foreground">{timeAgo(n.createdAt.toISOString())}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Hızlı erişim */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Hızlı Erişim</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2">
              {quick.map((q) => {
                const Icon = q.icon;
                return (
                  <Link key={q.href} href={q.href} className="flex items-center gap-2 rounded-md border p-2.5 text-sm transition-colors hover:bg-accent/50">
                    <Icon className="size-4 text-muted-foreground" /> {q.label}
                  </Link>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
