import { notFound, redirect } from "next/navigation";
import { getFeed } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";

export default async function FeedRulesPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card><CardContent className="py-12 text-center text-muted-foreground">Filtre Kuralları (F3) — yakında.</CardContent></Card>
    </div>
  );
}
