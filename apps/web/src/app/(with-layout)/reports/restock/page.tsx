import { redirect } from "next/navigation";
import { getAllFeedProductFacets, getAllFeedProductTabCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PoolProductsGrid } from "../../feeds/products/PoolProductsGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Stoğa Gelenler" };

export default async function RestockReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [facets, counts] = await Promise.all([getAllFeedProductFacets(tid), getAllFeedProductTabCounts(tid)]);

  return (
    <div>
      <PageHeader title="Stoğa Gelenler" parent="Raporlar" />
      <p className="mb-4 text-sm text-muted-foreground">Önceki senkronda stoğu tükenmiş (0) iken son senkronda yeniden stoğa giren ürünler. <strong>Yeni ürün değildir</strong> — daha önce havuzda vardı, sadece tekrar satışa hazır oldu.</p>
      <Card><CardContent><PoolProductsGrid lockedView="restock" facets={facets} counts={counts} /></CardContent></Card>
    </div>
  );
}
