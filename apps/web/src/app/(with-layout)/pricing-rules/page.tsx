import { redirect } from "next/navigation";
import { listPricingRules, listChannelsPage, getPublishedProductFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PricingRulesClient } from "./PricingRulesClient";

export const dynamic = "force-dynamic";

export default async function PricingRulesPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [rules, { rows: channels }, facets] = await Promise.all([
    listPricingRules(tid),
    listChannelsPage(tid, { pageIndex: 0, pageSize: 100 }),
    getPublishedProductFacets(tid),
  ]);

  return (
    <div>
      <PageHeader title="Fiyat Kuralları" parent="Ürünler" parentHref="/msc" />
      <Card><CardContent><PricingRulesClient initialRules={rules} channels={channels.map((c) => ({ id: c.id, name: c.name }))} facets={facets} /></CardContent></Card>
    </div>
  );
}
