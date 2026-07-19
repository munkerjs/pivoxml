import { notFound, redirect } from "next/navigation";
import { getFeed, listSuppliersPage, MATCH_METHODS, ENCODINGS, USER_AGENTS, CRON_PRESETS, FEED_CURRENCIES, FX_SOURCES } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { FeedForm, type FeedCatalogs } from "../FeedForm";
import { FeedTabs } from "../FeedTabs";

export const dynamic = "force-dynamic";

const catalogs: FeedCatalogs = {
  matchMethods: MATCH_METHODS, encodings: ENCODINGS, userAgents: USER_AGENTS,
  cronPresets: CRON_PRESETS, currencies: FEED_CURRENCIES, fxSources: FX_SOURCES,
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "Feed" };
    const { id } = await params;
    const feed = await getFeed(tid, id);
    if (!feed) return { title: "Feed" };
    return { title: feed.name.slice(0, 60) };
  } catch {
    return { title: "Feed" };
  }
}

export default async function EditFeedPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const { rows } = await listSuppliersPage(tid, { pageIndex: 0, pageSize: 1000 });
  const suppliers = rows.map((s) => ({ id: s.id, name: s.name }));
  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={feed.id} />
      <Card><CardContent><FeedForm feed={feed} suppliers={suppliers} catalogs={catalogs} /></CardContent></Card>
    </div>
  );
}
