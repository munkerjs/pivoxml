import { notFound, redirect } from "next/navigation";
import { getFeed, listFeedProductsPage, getFeedProductFacets, getFeedProductTabCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { ProductsGrid } from "./ProductsGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Havuz Ürünleri" };

export default async function FeedProductsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  // İlk sayfayı sunucuda ön-yükle ("Tüm Ürünler" görünümü) + filtre facet'leri + tab sayıları.
  const [first, facets, counts] = await Promise.all([
    listFeedProductsPage(tid, id, { pageIndex: 0, pageSize: 100, view: "all" }),
    getFeedProductFacets(tid, id),
    getFeedProductTabCounts(tid, id, feed.newProductDays),
  ]);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card><CardContent><ProductsGrid feedId={id} initialData={first} facets={facets} counts={counts} newProductDays={feed.newProductDays} /></CardContent></Card>
    </div>
  );
}
