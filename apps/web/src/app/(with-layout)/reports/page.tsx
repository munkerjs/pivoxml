import Link from "next/link";
import { redirect } from "next/navigation";
import {
  listSuppliersPage, listFeedsPage, getAllFeedProductTabCounts, listMasterStockCardsPage,
  listChannelsPage, listRemovedPublications,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { getCompetitorComparison } from "../pricing-rules/competitors/actions";
import {
  Truck, Store, Radar, PackageSearch, PackageCheck, ShoppingCart,
  PackagePlus, Unlink, ArrowRight, TrendingUp, TrendingDown, Minus, Eye, BarChart3,
} from "lucide-react";

export const dynamic = "force-dynamic";

const nf = (n: number) => n.toLocaleString("tr-TR");

export const metadata = { title: "Genel Bakış" };

export default async function ReportsOverviewPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");

  const [sup, feed, pool, pending, published, chan, removed404, comp, unlinked] = await Promise.all([
    listSuppliersPage(tid, { pageIndex: 0, pageSize: 1 }),
    listFeedsPage(tid, { pageIndex: 0, pageSize: 1 }),
    getAllFeedProductTabCounts(tid),
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "no" } }),
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "yes" } }),
    listChannelsPage(tid, { pageIndex: 0, pageSize: 1 }),
    listRemovedPublications(tid),
    getCompetitorComparison(),
    // Sitede aktif ama hiçbir feed'e bağlı OLMAYAN (feed'siz) ürünler — fiyat/stok otomatik güncellenmez.
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { source: "manual", sold: "yes" } }),
  ]);

  const nPool = pool.all, nNew = pool.new, nFeedRemoved = pool.removed, nRestock = pool.restock ?? 0;
  const nPending = pending.total, nPublished = published.total;
  const nSup = sup.total, nFeed = feed.total, nChan = chan.total;
  const n404 = removed404.length;
  const nUnlinked = unlinked.total;

  // Rakip fiyat durumu kovaları
  const cExp = comp.filter((r) => r.status === "expensive").length;
  const cChp = comp.filter((r) => r.status === "cheaper").length;
  const cEq = comp.filter((r) => r.status === "equal").length;
  const cComparable = cExp + cChp + cEq;
  const nTracked = comp.length;

  const metrics = [
    { label: "Yayınlanan Ürün", value: nPublished, icon: ShoppingCart, href: "/msc/sold", tint: "text-emerald-600" },
    { label: "Bağlı Site", value: nChan, icon: Store, href: "/channels", tint: "text-sky-600" },
    { label: "Rakip Takip Ürünü", value: nTracked, icon: Radar, href: "/pricing-rules/competitors", tint: "text-violet-600" },
    { label: "İşlem Bekleyen", value: nPending, icon: PackageCheck, href: "/msc", tint: "text-amber-600" },
  ];

  const funnel = [
    { label: "Bekleme Havuzu", value: nPool, icon: PackageSearch, href: "/feeds/products", desc: "Tedarikçiden gelen ham ürünler" },
    { label: "İşlem Bekleyenler", value: nPending, icon: PackageCheck, href: "/msc", desc: "Karta çevrildi, hazırlanıyor" },
    { label: "Yayınlanan", value: nPublished, icon: ShoppingCart, href: "/msc/sold", desc: "Sitelerde satışta" },
  ];
  const funnelMax = Math.max(nPool, nPending, nPublished, 1);
  const pct = (v: number) => (cComparable ? Math.round((v / cComparable) * 100) : 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Genel Bakış" parent="Raporlar" />

      {/* Metrik kartları */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <Link key={m.label} href={m.href}>
              <Card className="transition-colors hover:border-primary/50">
                <CardContent className="flex items-center justify-between gap-3 py-5">
                  <div>
                    <p className="text-sm text-muted-foreground">{m.label}</p>
                    <p className="text-3xl font-bold tabular-nums">{nf(m.value)}</p>
                  </div>
                  <div className={`flex size-11 items-center justify-center rounded-xl bg-muted/50 ${m.tint}`}><Icon className="size-5" /></div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Ürün Hattı funnel */}
      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Ürün Hattı</h3>
            <span className="text-xs text-muted-foreground">{nf(nSup)} tedarikçi · {nf(nFeed)} feed</span>
          </div>
          <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
            {funnel.map((s, i) => {
              const Icon = s.icon;
              const w = Math.max(6, Math.round((s.value / funnelMax) * 100));
              return (
                <div key={s.label} className="contents">
                  <Link href={s.href} className="group rounded-xl border p-4 transition-colors hover:border-primary/50">
                    <div className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4 text-primary" /> {s.label}</div>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{nf(s.value)}</p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/70" style={{ width: `${w}%` }} /></div>
                    <p className="mt-1.5 text-xs text-muted-foreground">{s.desc}</p>
                  </Link>
                  {i < funnel.length - 1 && <div className="hidden items-center justify-center text-muted-foreground sm:flex"><ArrowRight className="size-5" /></div>}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Rakip Fiyat Durumu */}
        <Card>
          <CardContent className="pt-6">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><Radar className="size-4 text-primary" /> Rakip Fiyat Durumu</h3>
              <Link href="/pricing-rules/competitors" className="text-xs text-primary hover:underline">Detay →</Link>
            </div>
            {nTracked === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Takip edilen ürün yok. Rakip Fiyat Takibi&apos;nden ekleyin.</p>
            ) : cComparable === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Karşılaştırılabilir veri yok — henüz çekim yapılmamış olabilir.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted/40">
                  {cExp > 0 && <div className="bg-red-500" style={{ width: `${pct(cExp)}%` }} title={`Pahalıyız: ${cExp}`} />}
                  {cEq > 0 && <div className="bg-muted-foreground/40" style={{ width: `${pct(cEq)}%` }} title={`Eşit: ${cEq}`} />}
                  {cChp > 0 && <div className="bg-emerald-500" style={{ width: `${pct(cChp)}%` }} title={`Ucuzuz: ${cChp}`} />}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <StatMini icon={<TrendingUp className="size-4" />} label="Pahalıyız" value={cExp} cls="text-red-600" />
                  <StatMini icon={<Minus className="size-4" />} label="Eşit" value={cEq} cls="text-muted-foreground" />
                  <StatMini icon={<TrendingDown className="size-4" />} label="Ucuzuz" value={cChp} cls="text-emerald-600" />
                </div>
                <p className="text-xs text-muted-foreground">Toplam {nf(nTracked)} takip · {nf(cComparable)} karşılaştırılabilir. Rakipten pahalı olduğunuz ürünlere repricing kuralı uygulayabilirsiniz.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ürün Hareketleri */}
        <Card>
          <CardContent className="pt-6">
            <h3 className="mb-3 text-sm font-semibold">Ürün Hareketleri</h3>
            <div className="space-y-2">
              <MoveRow icon={<PackagePlus className="size-4 text-emerald-600" />} label="Yeni Ürünler" desc="Havuza yeni düşen ürünler" value={nNew} href="/reports/new" />
              <MoveRow icon={<PackageCheck className="size-4 text-sky-600" />} label="Stoğa Gelenler" desc="Stoğu tükenmişken yeniden stoğa girenler" value={nRestock} href="/reports/restock" />
              <MoveRow icon={<Truck className="size-4 text-amber-600" />} label="Feed'den Kaldırılan" desc="Tedarikçiden düşen ham ürünler" value={nFeedRemoved} href="/reports/removed" />
              <MoveRow icon={<Unlink className="size-4 text-red-600" />} label="404 / Sitede Kapatılan" desc="Yayınken XML'den kaldırılıp stoğu sıfırlanan" value={n404} href="/reports/404" accent={n404 > 0} />
              <MoveRow icon={<Unlink className="size-4 text-amber-600" />} label="Bağlantısız Yayınlar" desc="Sitede aktif ama XML/tedarikçi bağlantısı olmayan" value={nUnlinked} href="/reports/unlinked" accent={nUnlinked > 0} />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { label: "Bekleme Havuzu", href: "/feeds/products", icon: PackageSearch },
          { label: "İşlem Bekleyenler", href: "/msc", icon: PackageCheck },
          { label: "Satış Analizi", href: "/reports/sales", icon: BarChart3 },
          { label: "Yayınlanan Ürünler", href: "/msc/sold", icon: ShoppingCart },
          { label: "Rakip Fiyat Takibi", href: "/pricing-rules/competitors", icon: Radar },
          { label: "404 Monitörü", href: "/reports/404", icon: Unlink },
          { label: "Bağlantısız Yayınlar", href: "/reports/unlinked", icon: Unlink },
        ].map((q) => { const Icon = q.icon; return (
          <Link key={q.href} href={q.href} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm hover:border-primary/50 hover:bg-muted/40">
            <Icon className="size-4 text-muted-foreground" /> {q.label}
          </Link>
        ); })}
      </div>
    </div>
  );
}

function StatMini({ icon, label, value, cls }: { icon: React.ReactNode; label: string; value: number; cls: string }) {
  return (
    <div className="rounded-lg border py-2">
      <div className={`flex items-center justify-center gap-1 ${cls}`}>{icon}<span className="text-lg font-bold tabular-nums">{nf(value)}</span></div>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function MoveRow({ icon, label, desc, value, href, accent }: { icon: React.ReactNode; label: string; desc: string; value: number; href: string; accent?: boolean }) {
  return (
    <Link href={href} className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:border-primary/50 ${accent ? "border-red-500/30 bg-red-500/5" : ""}`}>
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-lg bg-muted/50">{icon}</div>
        <div><p className="text-sm font-medium">{label}</p><p className="text-xs text-muted-foreground">{desc}</p></div>
      </div>
      <div className="flex items-center gap-2"><span className="text-xl font-bold tabular-nums">{nf(value)}</span><Eye className="size-4 text-muted-foreground" /></div>
    </Link>
  );
}
