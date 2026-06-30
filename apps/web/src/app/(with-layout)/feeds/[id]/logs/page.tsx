import { notFound, redirect } from "next/navigation";
import { getFeed, listFeedRuns } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { LogsTable } from "./LogsTable";

export const dynamic = "force-dynamic";

export default async function FeedLogsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const runs = await listFeedRuns(tid, id, 14);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card>
        <CardHeader><CardTitle>Loglar <span className="text-sm font-normal text-muted-foreground">(son 14 gün)</span></CardTitle></CardHeader>
        <CardContent><LogsTable feedId={id} runs={runs} /></CardContent>
      </Card>
    </div>
  );
}
