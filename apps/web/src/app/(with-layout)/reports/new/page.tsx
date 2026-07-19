import { redirect } from "next/navigation";
import { getAllFeedProductFacets, getAllFeedProductTabCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PoolProductsGrid } from "../../feeds/products/PoolProductsGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Yeni Ürünler" };

export default async function NewProductsReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [facets, counts] = await Promise.all([getAllFeedProductFacets(tid), getAllFeedProductTabCounts(tid)]);

  return (
    <div>
      <PageHeader title="Yeni Ürünler" parent="Raporlar" />
      <p className="mb-4 text-sm text-muted-foreground">Feed&apos;lerin son senkronlarında yeni gelen ürünler (feed ayarındaki &quot;yeni ürün gün&quot; eşiğine göre).</p>
      <Card><CardContent><PoolProductsGrid lockedView="new" facets={facets} counts={counts} /></CardContent></Card>
    </div>
  );
}
