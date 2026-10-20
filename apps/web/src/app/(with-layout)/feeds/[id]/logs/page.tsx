import { notFound, redirect } from "next/navigation";
import { getFeed, listFeedRunsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { RunsGrid } from "./RunsGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Feed Logları" };

export default async function FeedLogsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const first = await listFeedRunsPage(tid, id, { pageIndex: 0, pageSize: 100 });

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card>
        <CardHeader><CardTitle>Senkron Geçmişi <span className="text-sm font-normal text-muted-foreground">(son 14 gün)</span></CardTitle></CardHeader>
        <CardContent><RunsGrid feedId={id} initialData={first} /></CardContent>
      </Card>
    </div>
  );
}
