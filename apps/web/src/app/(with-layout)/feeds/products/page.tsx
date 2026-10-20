import { redirect } from "next/navigation";
import { listAllFeedProductsPage, getAllFeedProductFacets, getAllFeedProductTabCounts, getAutoStockSetting } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PoolProductsGrid } from "./PoolProductsGrid";
import { AutoStockSettings } from "./AutoStockSettings";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Ürünler" };

export default async function FeedProductPoolPage() {
  const gate = await requireModule("products"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [first, facets, counts, autoStock] = await Promise.all([
    listAllFeedProductsPage(tid, { pageIndex: 0, pageSize: 100, view: "all", filters: { msc: "not" }, sort: { id: "stock", desc: true } }),
    getAllFeedProductFacets(tid),
    getAllFeedProductTabCounts(tid),
    getAutoStockSetting(tid),
  ]);

  return (
    <div>
      <PageHeader title="Ürünler" parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <p className="mb-4 text-sm text-muted-foreground">Tüm tedarikçi feed&apos;lerinden gelen ham ürünler. Satmaya karar verdiklerini &quot;İşleme Al&quot; ile İşlem Bekleyenler&apos;e taşı.</p>
      <AutoStockSettings initial={autoStock} />
      <Card><CardContent><PoolProductsGrid initialData={first} facets={facets} counts={counts} /></CardContent></Card>
    </div>
  );
}
