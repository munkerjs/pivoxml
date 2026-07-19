import { notFound, redirect } from "next/navigation";
import { getFeed, listRules, ACTION_TYPES, CONDITION_LOGICS, PRODUCT_FIELDS } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { RulesTable } from "./RulesTable";

const ACTION_LABELS: Record<string, string> = Object.fromEntries(ACTION_TYPES.map((a) => [a.key, a.label]));

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Dönüşüm Kuralları" };

export default async function FeedRulesPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await requireModule("rules"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const rules = await listRules(tid, id);

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />

      <Card>
        <CardHeader><CardTitle>XML Kuralları</CardTitle></CardHeader>
        <CardContent>
          <RulesTable feedId={id} rules={rules} actionTypes={ACTION_TYPES} logics={CONDITION_LOGICS} targetFields={PRODUCT_FIELDS} actionLabels={ACTION_LABELS} />
        </CardContent>
      </Card>
    </div>
  );
}
