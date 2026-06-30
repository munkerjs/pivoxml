import { notFound, redirect } from "next/navigation";
import { getFeed, countFeedProducts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { ProductsGrid } from "./ProductsGrid";
import { RunFeedButton } from "./RunFeedButton";

export default async function FeedProductsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const total = await countFeedProducts(tid, id);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Havuzdaki ürün sayısı: <span className="font-medium text-foreground">{total}</span></p>
        <RunFeedButton feedId={id} />
      </div>
      <Card><CardContent><ProductsGrid feedId={id} /></CardContent></Card>
    </div>
  );
}
