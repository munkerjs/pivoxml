import Link from "next/link";
import { Suspense } from "react";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import {
  getAllFeedProductTabCounts, listMasterStockCardsPage, listMyNotifications, mscFinanceSummary, getTenantPortalAccess,
  getShopDashboardStats, dashboardOverview, listFeedsPage, feedMovements,
  type MscFinanceSummary, type ShopDashboardStats, type DashboardOverview,
} from "@velocity/db";
import { getTenantSubscriptionState } from "@/lib/subscription";
import { timeAgo } from "@/lib/feeds/format";
import { SubscriptionCard } from "./SubscriptionCard";
import { SalesChart } from "./SalesChart";
import { FeedMovements } from "./FeedMovements";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Boxes, ClipboardCheck, ClipboardList, CloudDownload, Compass, Inbox, PackageCheck,
  PackageSearch, PackageX, Radar, ShoppingBag, ShoppingCart, SlidersHorizontal, Store, TrendingUp, TriangleAlert, Wallet, Receipt, Trophy,
} from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Genel Bakış" };

const fmtTRY = (n: number) => "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 0 });
const fmtN = (n: number) => n.toLocaleString("tr-TR");
const delta = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);
const DOT: Record<string, string> = { info: "bg-sky-500", success: "bg-emerald-500", warning: "bg-amber-500", error: "bg-destructive" };
const CH_TYPE: Record<string, string> = { woocommerce: "WooCommerce", smartstore: "SmartStore", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", shop: "Dükkân" };
/** Sipariş durumları: etiket + renk (dağılım çubuğu ve rozetler). */
const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: "Bekliyor", color: "var(--sev-warning)" },
  processing: { label: "Hazırlanıyor", color: "var(--sev-notice)" },
  shipped: { label: "Kargoda", color: "var(--progress)" },
  delivered: { label: "Tamamlandı", color: "var(--sev-success)" },
  cancelled: { label: "İptal", color: "var(--sev-critical)" },
  returned: { label: "İade", color: "#f97316" },
  refunded: { label: "İade/Ret", color: "#fb923c" },
};
type Tone = "blue" | "green" | "amber" | "red" | "violet" | "cyan" | "slate";
const TONE: Record<Tone, string> = {
  blue: "bg-[color-mix(in_srgb,var(--sev-notice)_12%,transparent)] text-[var(--sev-notice)]",
  green: "bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] text-[var(--sev-success)]",
  amber: "bg-[color-mix(in_srgb,var(--sev-warning)_14%,transparent)] text-[var(--sev-warning-fg)]",
  red: "bg-[color-mix(in_srgb,var(--sev-critical)_12%,transparent)] text-[var(--sev-critical)]",
  violet: "bg-[color-mix(in_srgb,var(--progress)_12%,transparent)] text-[var(--progress)]",
  cyan: "bg-cyan-500/12 text-cyan-600 dark:text-cyan-400",
  slate: "bg-muted text-muted-foreground",
};

const EMPTY_OV: DashboardOverview = {
  today: { revenue: 0, profit: 0, orders: 0, realized: 0, units: 0 }, yesterday: { revenue: 0, profit: 0, orders: 0, realized: 0, units: 0 },
  month: { revenue: 0, profit: 0, orders: 0, realized: 0, units: 0 }, lastMonthSameDay: { revenue: 0, profit: 0, orders: 0, realized: 0, units: 0 },
  week: { revenue: 0, profit: 0, orders: 0, realized: 0, units: 0 }, daily: [], statusToday: {}, status7d: {}, topProducts: [], channels: [], recent: [],
  products: { published: 0, outOfStock: 0, lowStock: 0 }, sites: { active: 0, total: 0, marketplaces: 0, activeMarketplaces: 0 },
};

export default async function DashboardPage() {
  const [tid, uid, subState] = await Promise.all([currentTenantId(), currentUserId(), getTenantSubscriptionState()]);
  let ov = EMPTY_OV, nPool = 0, nPending = 0, nFeeds = 0, portalEnabled = false;
  let notifs: Awaited<ReturnType<typeof listMyNotifications>> = [];
  let fin: MscFinanceSummary = { publishedCount: 0, potentialProfitTRY: 0, stockCostTRY: 0, stockSaleValueTRY: 0, avgMarginPct: 0, totalStockUnits: 0, lowStockCount: 0 };
  let shop: ShopDashboardStats = { shopCount: 0, activeShops: 0, pendingReview: 0, pendingOrders: 0 };
  if (tid) {
    const [o, pool, pend, feeds, ns, fs, pa] = await Promise.all([
      dashboardOverview(tid),
      getAllFeedProductTabCounts(tid),
      listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "no" } }),
      listFeedsPage(tid, { pageIndex: 0, pageSize: 1 }),
      uid ? listMyNotifications(tid, uid, 6) : Promise.resolve([]),
      mscFinanceSummary(tid),
      getTenantPortalAccess(tid),
    ]);
    ov = o; nPool = pool.all; nPending = pend.total; nFeeds = feeds.total; notifs = ns; fin = fs; portalEnabled = pa.enabled;
    if (portalEnabled) shop = await getShopDashboardStats(tid).catch(() => shop);
  }
  const { today, yesterday, month, lastMonthSameDay } = ov;
  const dayOfMonth = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", day: "numeric" }).format(new Date()));
  const todayLabel = new Date().toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "long", day: "numeric", month: "long" });
  const margin = (r: number, p: number) => (r > 0 ? (p / r) * 100 : 0);
  const st7 = Object.entries(ov.status7d).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const st7Total = st7.reduce((s, [, v]) => s + v, 0);
  const maxQty = Math.max(1, ...ov.topProducts.map((p) => p.qty));
  const outPct = ov.products.published > 0 ? (ov.products.outOfStock / ov.products.published) * 100 : 0;

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{todayLabel}</div>
          <h2 className="text-xl font-bold tracking-tight">Genel Bakış</h2>
          <p className="text-sm text-muted-foreground">Bugün {fmtN(today.orders)} sipariş, {fmtTRY(today.revenue)} ciro ve {fmtTRY(today.profit)} kâr. Ciro ve kâr hazırlanan, kargodaki ve tamamlanan siparişlerden.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/channels/orders" className="inline-flex h-(--btn-h-sm) items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent"><ClipboardList className="size-4" /> Siparişler</Link>
          <Link href="/msc/sold" className="inline-flex h-(--btn-h-sm) items-center gap-1.5 rounded-md bg-cta px-3 text-sm font-medium text-cta-foreground hover:bg-(--cta-hover)"><ShoppingCart className="size-4" /> Yayınlanan Ürünler</Link>
        </div>
      </div>

      {subState && <SubscriptionCard state={subState} />}

      {/* Günün özeti */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi href="/channels/orders" icon={<Wallet className="size-5" />} tone="blue" label="Günün Cirosu" value={fmtTRY(today.revenue)}
          d={delta(today.revenue, yesterday.revenue)} sub={`Dün ${fmtTRY(yesterday.revenue)}`} />
        <Kpi href="/reports/profit" icon={<TrendingUp className="size-5" />} tone="green" label="Günün Kârı" value={fmtTRY(today.profit)} valueTone={today.profit < 0 ? "bad" : undefined}
          d={delta(today.profit, yesterday.profit)} sub={`Marj %${margin(today.revenue, today.profit).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} · Dün ${fmtTRY(yesterday.profit)}`} />
        <Kpi href="/channels/orders" icon={<Receipt className="size-5" />} tone="violet" label="Günün Siparişi" value={fmtN(today.orders)}
          d={delta(today.orders, yesterday.orders)} sub={`${fmtN(today.realized)} gerçekleşen · ${fmtN(today.units)} adet ürün`} />
        <Kpi href="/reports/profit" icon={<ShoppingBag className="size-5" />} tone="amber" label="Bu Ay Ciro" value={fmtTRY(month.revenue)}
          d={delta(month.revenue, lastMonthSameDay.revenue)} dLabel="geçen aya göre"
          sub={`Kâr ${fmtTRY(month.profit)} · Günlük ort. ${fmtTRY(month.revenue / Math.max(1, dayOfMonth))}`} />
      </div>

      {/* Satış özeti + mağaza durumu */}
      <div className="grid gap-3 lg:grid-cols-12">
        <Box className="lg:col-span-8" title="Satış Özeti" desc="Son 14 gün — çubuğun üzerine gelince gün ayrıntısı">
          <SalesChart daily={ov.daily} />
        </Box>
        <Box className="lg:col-span-4" title="Mağaza Durumu">
          <div className="space-y-3.5">
            <Row icon={<Store className="size-4" />} tone="blue" href="/channels" label="Aktif Siteler" sub={ov.sites.marketplaces ? `Pazaryeri ${ov.sites.activeMarketplaces}/${ov.sites.marketplaces} aktif` : "Bağlı satış siteleri"} value={`${ov.sites.active}/${ov.sites.total}`} />
            <Row icon={<ShoppingCart className="size-4" />} tone="green" href="/msc/sold" label="Satıştaki Ürünler" sub="Aktif kanallarda yayında" value={fmtN(ov.products.published)} />
            <Row icon={<PackageX className="size-4" />} tone="red" href="/msc/sold" label="Stoğu Bitenler" sub={`Yayındakilerin %${outPct.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}'i`} value={fmtN(ov.products.outOfStock)} bar={outPct} barColor="var(--sev-critical)" />
            <Row icon={<TriangleAlert className="size-4" />} tone="amber" href="/msc/sold" label="Düşük Stok" sub="Min. stok seviyesinde / altında" value={fmtN(ov.products.lowStock)} />
            <Row icon={<PackageCheck className="size-4" />} tone="violet" href="/msc" label="İşlem Bekleyenler" sub="Karta çevrildi, yayına hazır" value={fmtN(nPending)} />
            <Row icon={<Boxes className="size-4" />} tone="cyan" label="Stok Maliyeti" sub={`Ortalama marj %${fin.avgMarginPct.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`} value={fmtTRY(fin.stockCostTRY)} />
          </div>
        </Box>
      </div>

      {/* Tedarikçi (XML) hareketleri — ayrı akışla yüklenir, sayfayı bekletmez. */}
      {tid && (
        <Box title={<span className="flex items-center gap-1.5"><CloudDownload className="size-4 text-[var(--sev-notice)]" /> Tedarikçi Hareketleri</span>}
          desc="XML feed'lerinden havuza yeni gelen, stoğa dönen ve kaldırılan ürünler"
          action={<Link href="/feeds/products" className="text-xs text-[var(--link)] hover:underline">Bekleme Havuzu</Link>}>
          <Suspense fallback={<div className="grid gap-4 lg:grid-cols-12"><div className="vt-skel h-64 rounded-lg lg:col-span-7" /><div className="vt-skel h-64 rounded-lg lg:col-span-5" /></div>}>
            <FeedMovementsSection tid={tid} />
          </Suspense>
        </Box>
      )}

      {/* Sipariş durumu + çok satanlar */}
      <div className="grid gap-3 lg:grid-cols-12">
        <Box className="lg:col-span-4" title="Sipariş Durumu" desc="Son 7 gün" action={<Link href="/channels/orders" className="text-xs text-[var(--link)] hover:underline">Siparişler</Link>}>
          <div className="text-[34px] leading-10 font-bold tabular-nums">{fmtN(st7Total)}</div>
          <div className="text-xs text-muted-foreground">sipariş · {fmtTRY(ov.week.revenue)} ciro · {fmtN(ov.week.units)} adet</div>
          <div className="mt-4 flex h-2.5 gap-1 overflow-hidden">
            {st7.map(([k, v]) => <span key={k} className="h-full rounded-full" style={{ width: `${(v / st7Total) * 100}%`, background: STATUS[k]?.color ?? "var(--muted-foreground)" }} title={`${STATUS[k]?.label ?? k}: ${v}`} />)}
            {!st7.length && <span className="h-full w-full rounded-full bg-muted" />}
          </div>
          <ul className="mt-4 space-y-2.5">
            {st7.map(([k, v]) => (
              <li key={k} className="flex items-center gap-2 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: STATUS[k]?.color }} />
                <span className="flex-1">{STATUS[k]?.label ?? k}</span>
                <span className="tabular-nums text-muted-foreground">{fmtN(v)}</span>
                <span className="w-11 text-right font-semibold tabular-nums">%{Math.round((v / st7Total) * 100)}</span>
              </li>
            ))}
            {!st7.length && <li className="text-sm text-muted-foreground">Son 7 günde sipariş yok.</li>}
          </ul>
        </Box>
        <Box className="lg:col-span-8" title={<span className="flex items-center gap-1.5"><Trophy className="size-4 text-[var(--sev-warning)]" /> Çok Satanlar</span>} desc="Son 30 gün · gerçekleşen siparişler, adede göre" pad="none">
          {ov.topProducts.length ? (
            <ul className="divide-y">
              {ov.topProducts.map((p, i) => (
                <li key={p.key} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-4 text-center text-xs font-semibold text-muted-foreground tabular-nums">{i + 1}</span>
                  {p.image
                    // eslint-disable-next-line @next/next/no-img-element -- ürün görseli harici URL
                    ? <img src={p.image} alt="" className="size-10 shrink-0 rounded-md border bg-white object-contain" loading="lazy" />
                    : <span className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
                  <div className="min-w-0 flex-1">
                    {p.mscId ? <Link href={`/msc/${p.mscId}?from=sold`} className="line-clamp-1 text-sm font-medium hover:underline">{p.name}</Link> : <span className="line-clamp-1 text-sm font-medium">{p.name}</span>}
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(p.qty / maxQty) * 100}%` }} /></div>
                  </div>
                  <div className="w-20 text-right"><div className="text-sm font-semibold tabular-nums">{fmtN(p.qty)}</div><div className="text-[11px] text-muted-foreground">adet</div></div>
                  <div className="hidden w-24 text-right sm:block"><div className="text-sm tabular-nums">{fmtTRY(p.revenue)}</div><div className={`text-[11px] tabular-nums ${p.profit < 0 ? "text-destructive" : "text-emerald-600"}`}>{p.profit >= 0 ? "+" : ""}{fmtTRY(p.profit)} kâr</div></div>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-10 text-center text-sm text-muted-foreground">Son 30 günde satış yok.</p>}
        </Box>
      </div>

      {/* Kanal performansı + son siparişler */}
      <div className="grid gap-3 lg:grid-cols-12">
        <Box className="lg:col-span-8" title="Kanal Performansı" desc="Bugün ve son 30 gün" pad="none" action={<Link href="/reports/profit" className="text-xs text-[var(--link)] hover:underline">Kârlılık raporu</Link>}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <th className="px-4 py-2.5">Kanal</th><th className="px-3 py-2.5 text-right">Bugün</th><th className="px-3 py-2.5 text-right">Bugün Ciro</th>
                <th className="px-3 py-2.5 text-right">30g Sipariş</th><th className="px-3 py-2.5 text-right">30g Ciro</th><th className="px-4 py-2.5 text-right">30g Kâr</th>
              </tr></thead>
              <tbody>
                {ov.channels.map((c) => {
                  const m = margin(c.revenue30, c.profit30);
                  return (
                    <tr key={c.id ?? c.name} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="px-4 py-2.5">
                        {c.id ? <Link href={`/channels/${c.id}`} className="font-medium hover:underline">{c.name}</Link> : <span className="font-medium">{c.name}</span>}
                        <div className="text-[11px] text-muted-foreground">{CH_TYPE[c.type] ?? c.type}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{c.ordersToday ? <span className="rounded bg-[color-mix(in_srgb,var(--sev-notice)_12%,transparent)] px-1.5 py-0.5 font-semibold text-[var(--sev-notice)]">{fmtN(c.ordersToday)}</span> : <span className="text-muted-foreground">0</span>}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmtTRY(c.revenueToday)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmtN(c.orders30)}</td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">{fmtTRY(c.revenue30)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums"><span className={c.profit30 < 0 ? "text-destructive" : "text-emerald-600"}>{fmtTRY(c.profit30)}</span><div className="text-[11px] text-muted-foreground">%{m.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} marj</div></td>
                    </tr>
                  );
                })}
                {!ov.channels.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">Son 30 günde sipariş yok.</td></tr>}
              </tbody>
            </table>
          </div>
        </Box>
        <Box className="lg:col-span-4" title="Son Siparişler" pad="none" action={<Link href="/channels/orders" className="text-xs text-[var(--link)] hover:underline">Tümü</Link>}>
          <ul className="divide-y">
            {ov.recent.map((o) => {
              const s = STATUS[o.status];
              const href = o.source === "woocommerce" && !o.readOnly && o.channelId ? `/channels/${o.channelId}/orders/${o.number}` : "/channels/orders";
              return (
                <li key={o.id}>
                  <Link href={href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: s?.color }} title={s?.label} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">#{o.number} · {o.customer ?? "—"}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{o.channelName ?? CH_TYPE[o.source] ?? o.source} · {o.date ? timeAgo(o.date) : "—"} · {s?.label ?? o.status}</div>
                    </div>
                    <span className="text-sm font-semibold tabular-nums">{fmtTRY(o.total)}</span>
                  </Link>
                </li>
              );
            })}
            {!ov.recent.length && <li className="px-4 py-10 text-center text-sm text-muted-foreground">Henüz sipariş yok.</li>}
          </ul>
        </Box>
      </div>

      {/* Dükkânlar (portal açıksa) */}
      {portalEnabled && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi href="/suppliers/shops" icon={<Store className="size-5" />} tone="blue" label="Dükkânlar" value={fmtN(shop.shopCount)} sub={`${fmtN(shop.activeShops)} aktif`} />
          <Kpi href="/suppliers/review" icon={<Inbox className="size-5" />} tone={shop.pendingReview ? "amber" : "slate"} label="İncelenecek Ürün" value={fmtN(shop.pendingReview)} sub="Dükkânlardan gelen, onay bekliyor" />
          <Kpi href="/suppliers/shop-orders" icon={<ClipboardCheck className="size-5" />} tone={shop.pendingOrders ? "amber" : "slate"} label="Bekleyen Dükkân Siparişi" value={fmtN(shop.pendingOrders)} sub="Dükkâna gönderilen, onay bekliyor" />
          <Kpi href="/suppliers/discover" icon={<Compass className="size-5" />} tone="violet" label="Keşfet" value="Aç →" sub="Dükkânlar-arası ürün pazarı" />
        </div>
      )}

      {/* Ürün akışı + bildirimler + hızlı erişim */}
      <div className="grid gap-3 lg:grid-cols-12">
        <Box className="lg:col-span-5" title="Ürün Akışı" desc="Tedarikçiden satışa">
          <div className="flex items-stretch gap-2">
            {[
              { label: "Havuz", value: nPool, href: "/feeds/products", icon: <PackageSearch className="size-4" />, tone: "slate" as Tone },
              { label: "İşlem Bekleyen", value: nPending, href: "/msc", icon: <PackageCheck className="size-4" />, tone: "violet" as Tone },
              { label: "Yayında", value: ov.products.published, href: "/msc/sold", icon: <ShoppingCart className="size-4" />, tone: "green" as Tone },
            ].map((s, i, arr) => (
              <div key={s.label} className="flex flex-1 items-center gap-2">
                <Link href={s.href} className="flex-1 rounded-lg border p-3 hover:bg-muted/40">
                  <span className={`mb-2 grid size-8 place-items-center rounded-md ${TONE[s.tone]}`}>{s.icon}</span>
                  <div className="text-lg font-bold tabular-nums">{fmtN(s.value)}</div>
                  <div className="text-[11px] text-muted-foreground">{s.label}</div>
                </Link>
                {i < arr.length - 1 && <ArrowRight className="size-4 shrink-0 text-muted-foreground" />}
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{fmtN(nFeeds)} tedarikçi feed&apos;i bağlı.</p>
        </Box>
        <Box className="lg:col-span-4" title={<span className="flex items-center gap-1.5"><Bell className="size-4" /> Son Bildirimler</span>} pad="none" action={<Link href="/notifications" className="text-xs text-[var(--link)] hover:underline">Tümü</Link>}>
          {notifs.length ? (
            <ul className="divide-y">
              {notifs.map((n) => (
                <li key={n.id} className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT[n.level] ?? DOT.info}`} />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm ${n.read ? "font-medium" : "font-semibold"}`}>{n.title}</p>
                    {n.body && <p className="line-clamp-1 text-xs text-muted-foreground">{n.body}</p>}
                    <p className="text-[11px] text-muted-foreground">{timeAgo(n.createdAt.toISOString())}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-8 text-center text-sm text-muted-foreground">Bildirim yok.</p>}
        </Box>
        <Box className="lg:col-span-3" title="Hızlı Erişim">
          <div className="grid gap-1.5">
            {[
              { label: "Tedarikçi Feedleri", href: "/feeds", icon: CloudDownload },
              { label: "Fiyat Kuralları", href: "/pricing-rules", icon: SlidersHorizontal },
              { label: "Rakip Fiyat Takibi", href: "/pricing-rules/competitors", icon: Radar },
              { label: "Siteler", href: "/channels", icon: Store },
              { label: "Kârlılık Raporu", href: "/reports/profit", icon: TrendingUp },
            ].map((q) => {
              const Icon = q.icon;
              return <Link key={q.href} href={q.href} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60"><Icon className="size-4 text-muted-foreground" /> {q.label}</Link>;
            })}
          </div>
        </Box>
      </div>
    </div>
  );
}

async function FeedMovementsSection({ tid }: { tid: string }) {
  const data = await feedMovements(tid).catch(() => null);
  if (!data) return <p className="py-6 text-center text-sm text-muted-foreground">Tedarikçi hareketleri şu an yüklenemedi.</p>;
  return <FeedMovements data={data} />;
}

/** Beyaz kart (örnekteki gibi): başlık + açıklama + sağda eylem. */
function Box({ title, desc, action, children, className = "", pad = "md" }: { title: React.ReactNode; desc?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; pad?: "md" | "none" }) {
  return (
    <section className={`min-w-0 rounded-xl border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04)] ${className}`}>
      <header className={`flex items-start justify-between gap-3 px-4 pt-4 ${pad === "none" ? "pb-3" : "pb-0"}`}>
        <div className="min-w-0"><h3 className="text-[15px] font-semibold">{title}</h3>{desc && <p className="text-xs text-muted-foreground">{desc}</p>}</div>
        {action}
      </header>
      <div className={pad === "md" ? "p-4" : ""}>{children}</div>
    </section>
  );
}
/** Üst KPI kartı: renkli ikon kutusu + büyük değer + ▲▼ değişim. */
function Kpi({ icon, tone, label, value, sub, d, dLabel = "düne göre", href, valueTone }: { icon: React.ReactNode; tone: Tone; label: string; value: string; sub?: string; d?: number | null; dLabel?: string; href?: string; valueTone?: "bad" }) {
  const up = d != null && d > 0, down = d != null && d < 0;
  const body = (
    <div className="flex h-full items-start gap-3 rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors hover:border-[color-mix(in_srgb,var(--link)_40%,var(--border))]">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${TONE[tone]}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={`text-[24px] leading-8 font-bold tracking-tight tabular-nums ${valueTone === "bad" ? "text-destructive" : ""}`}>{value}</div>
        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
          {d != null && (
            <span className={`inline-flex items-center font-semibold ${up ? "text-emerald-600" : down ? "text-destructive" : ""}`}>
              {up ? <ArrowUpRight className="size-3" /> : down ? <ArrowDownRight className="size-3" /> : null}%{Math.abs(d).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}
            </span>
          )}
          {d != null && <span>{dLabel}</span>}
          {sub && <span className="w-full truncate">{sub}</span>}
        </div>
      </div>
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}
/** Mağaza durumu satırı (örnekteki "Latest Update" listesi gibi). */
function Row({ icon, tone, label, sub, value, href, bar, barColor }: { icon: React.ReactNode; tone: Tone; label: string; sub: string; value: string; href?: string; bar?: number; barColor?: string }) {
  const inner = (
    <div className="flex items-center gap-3">
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${TONE[tone]}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        <div className="truncate text-[11px] text-muted-foreground">{sub}</div>
        {bar != null && <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.min(100, bar)}%`, background: barColor }} /></div>}
      </div>
      <span className="text-[15px] font-semibold tabular-nums">{value}</span>
    </div>
  );
  return href ? <Link href={href} className="-mx-2 block rounded-lg px-2 py-1 hover:bg-muted/40">{inner}</Link> : <div className="-mx-2 px-2 py-1">{inner}</div>;
}
