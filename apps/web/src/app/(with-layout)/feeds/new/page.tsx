import { redirect } from "next/navigation";
import { listSuppliersPage, MATCH_METHODS, ENCODINGS, USER_AGENTS, CRON_PRESETS, FEED_CURRENCIES, FX_SOURCES } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { FeedForm, type FeedCatalogs } from "../FeedForm";

const catalogs: FeedCatalogs = {
  matchMethods: MATCH_METHODS, encodings: ENCODINGS, userAgents: USER_AGENTS,
  cronPresets: CRON_PRESETS, currencies: FEED_CURRENCIES, fxSources: FX_SOURCES,
};

export const metadata = { title: "Yeni Feed" };

export default async function NewFeedPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { rows } = await listSuppliersPage(tid, { pageIndex: 0, pageSize: 1000 });
  const suppliers = rows.map((s) => ({ id: s.id, name: s.name }));
  return (
    <div>
      <PageHeader title="Yeni Feed" parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <Card><CardContent><FeedForm suppliers={suppliers} catalogs={catalogs} /></CardContent></Card>
    </div>
  );
}
