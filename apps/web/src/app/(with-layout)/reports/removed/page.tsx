import { redirect } from "next/navigation";
import { getAllFeedProductFacets, getAllFeedProductTabCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PoolProductsGrid } from "../../feeds/products/PoolProductsGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Kaldırılan Ürünler" };

export default async function RemovedProductsReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [facets, counts] = await Promise.all([getAllFeedProductFacets(tid), getAllFeedProductTabCounts(tid)]);

  return (
    <div>
      <PageHeader title="Kaldırılan Ürünler" parent="Raporlar" />
      <p className="mb-4 text-sm text-muted-foreground">Tedarikçi feed&apos;inden düşen (son senkronda görülmeyen) ürünler. Sattıklarınızdan biri kaldırıldıysa burada görünür.</p>
      <Card><CardContent><PoolProductsGrid lockedView="removed" facets={facets} counts={counts} /></CardContent></Card>
    </div>
  );
}
