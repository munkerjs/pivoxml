import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getAllFeedProductFacets, getAllFeedProductTabCounts, listMasterStockCardsPage, listActivePricingRules,
  listRemovedPublications, suspiciousMscCounts,
} from "@velocity/db";
import { Unlink } from "lucide-react";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import { requireModule } from "@/lib/moduleGate";
import type { PrRule } from "@/lib/msc/pricingRules";
import { currentTenantId } from "@/lib/tenant";
import { PRODUCT_STATUS_TABS, productStatusTab, productStatusHref, type ProductStatusTab } from "@/lib/reports/productStatusTabs";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PoolProductsGrid } from "../../feeds/products/PoolProductsGrid";
import { MscGrid } from "../../msc/MscGrid";
import { Monitor404 } from "../404/Monitor404";
import { ReconcileReportGrid } from "../ReconcileReportGrid";
import { SuspiciousReport } from "../suspicious/SuspiciousReport";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ürün Durumları" };

async function pricingRules(tid: string): Promise<PrRule[]> {
  const ruleRows = await listActivePricingRules(tid);
  return ruleRows.map((r) => ({
    id: r.id, name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));
}

const Desc = ({ children }: { children: React.ReactNode }) => <p className="mb-4 max-w-4xl text-sm text-muted-foreground">{children}</p>;

/** Sekme içeriği — yalnız açık sekmenin verisi yüklenir. Grid ve süzgeçler eski rapor sayfalarıyla AYNI bileşenler. */
async function TabBody({ tab, tid }: { tab: ProductStatusTab; tid: string }) {
  if (tab === "new" || tab === "restock" || tab === "removed") {
    const [facets, counts] = await Promise.all([getAllFeedProductFacets(tid), getAllFeedProductTabCounts(tid)]);
    return (
      <>
        {tab === "new" && <Desc>Feed&apos;lerin son senkronlarında yeni gelen ürünler (feed ayarındaki &quot;yeni ürün gün&quot; eşiğine göre).</Desc>}
        {tab === "restock" && <Desc>Önceki senkronda stoğu tükenmiş (0) iken son senkronda yeniden stoğa giren ürünler. <strong>Yeni ürün değildir</strong> — daha önce havuzda vardı, sadece tekrar satışa hazır oldu.</Desc>}
        {tab === "removed" && <Desc>Tedarikçi feed&apos;inden düşen (son senkronda görülmeyen) ürünler. Sattıklarınızdan biri kaldırıldıysa burada görünür.</Desc>}
        <Card><CardContent><PoolProductsGrid key={tab} lockedView={tab} facets={facets} counts={counts} /></CardContent></Card>
      </>
    );
  }
  if (tab === "manual-stock") {
    const gate = await requireModule("msc"); if (gate) return gate;
    const [first, facets, rules] = await Promise.all([
      listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { exhaustedManualStock: true } }),
      cachedMscFacets(tid), pricingRules(tid),
    ]);
    return (
      <>
        <Desc>Manuel veya kilitli ortak stoğu tükenen ürünler ve site ek stoğu tükenen ürünler. Her ürün bir kez listelenir; <strong>Tükenen Stok</strong> sütununda ortak stok veya ilgili siteler gösterilir. Site ek stoğu tükenmiş olsa da tedarikçi stoğu varsa ürün satışta kalabilir.</Desc>
        <Card><CardContent><MscGrid initialData={first} baseFilter={{ exhaustedManualStock: true }} facets={facets} rules={rules} /></CardContent></Card>
      </>
    );
  }
  if (tab === "404") {
    const rows = (await listRemovedPublications(tid)).map((r) => ({ ...r, removedAt: r.removedAt.toISOString() }));
    return (
      <>
        <Desc>
          Tedarikçi XML&apos;inden kaldırıldığı için sitelerinizde stoğu 0&apos;a çekilen yayınlanmış ürünler. Ürünler silinmez; tekrar gelirse otomatik yayına döner.
          Ürün <strong>sitenizden silinmişse</strong> (senkronda 404), otomatik <strong>yayından düşürülür</strong> ve size bildirim gönderilir; ayrıntı ilgili sitenin <strong>Geçmiş</strong> sekmesinde.
        </Desc>
        <Card><CardContent className="pt-6"><Monitor404 rows={rows} /></CardContent></Card>
      </>
    );
  }
  if (tab === "unlinked") {
    const [facets, rules, count] = await Promise.all([
      cachedMscFacets(tid), pricingRules(tid),
      listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { source: "manual", sold: "yes" } }),
    ]);
    return (
      <>
        <Card className={`mb-4 ${count.total > 0 ? "border-amber-500/40 bg-amber-500/5" : ""}`}>
          <CardContent className="flex items-start gap-3 py-4 text-sm">
            <Unlink className={`mt-0.5 size-5 shrink-0 ${count.total > 0 ? "text-amber-600" : "text-muted-foreground"}`} />
            <p>
              Sitede <strong>aktif (yayında)</strong> olup hiçbir <strong>XML/tedarikçi feed&apos;ine bağlı olmayan</strong> ürünler.
              Fiyat ve stokları feed senkronundan <strong>otomatik güncellenmez</strong> — elle yönetilir.
              {count.total > 0 ? <> Şu an <strong className="tabular-nums">{count.total.toLocaleString("tr-TR")}</strong> ürün bu durumda.</> : <> Şu an bu durumda ürün yok.</>}
            </p>
          </CardContent>
        </Card>
        <Card><CardContent><MscGrid baseFilter={{ source: "manual", sold: "yes" }} facets={facets} rules={rules} /></CardContent></Card>
      </>
    );
  }
  if (tab === "site-only") {
    return (
      <>
        <Desc>Mağazalarınızda satışta olup XML havuzunda karşılığı bulunmayan ürünler (son devralma taramasından). Bu ürünleri seçip <strong>manuel ürün</strong> olarak açarsanız fiyat/stok/senkronu buradan yönetebilirsiniz.</Desc>
        <Card><CardContent className="pt-4"><ReconcileReportGrid key="siteonly" kind="siteonly" /></CardContent></Card>
      </>
    );
  }
  if (tab === "loss-making") {
    return (
      <>
        <Desc>Site satış fiyatı, havuz net maliyetinin altında olan ürünler (mevcut marj &lt; 0; son devralma taramasından). Devralınca otomatik fiyatla önceliklendirilmeli.</Desc>
        <Card><CardContent className="pt-4"><ReconcileReportGrid key="loss" kind="loss" /></CardContent></Card>
      </>
    );
  }
  const counts = await suspiciousMscCounts(tid);
  return (
    <>
      <Desc>Eksik/hatalı olabilecek ürün kartları — her alt sekme bir kontrol. Düzeltilecek ürünlere buradan hızlıca ulaşın.</Desc>
      <Card><CardContent><SuspiciousReport counts={counts} /></CardContent></Card>
    </>
  );
}

export default async function ProductStatusPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const tab = productStatusTab((await searchParams).tab);

  return (
    <div>
      <PageHeader title="Ürün Durumları" parent="Raporlar" />
      <nav className="mb-4 flex flex-wrap gap-1.5 border-b pb-3" aria-label="Ürün durumu sekmeleri">
        {PRODUCT_STATUS_TABS.map((t) => (
          <Link key={t.key} href={productStatusHref(t.key)} scroll={false}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${t.key === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            aria-current={t.key === tab ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      <TabBody tab={tab} tid={tid} />
    </div>
  );
}
