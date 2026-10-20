import { redirect } from "next/navigation";
import { listMasterStockCardsPage, getMscFacets, listActivePricingRules } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "./MscGrid";
import type { PrRule } from "@/lib/msc/pricingRules";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "İşlem Bekleyenler" };

export default async function MscListPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [first, facets, ruleRows] = await Promise.all([
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 100, filters: { sold: "no" } }),
    getMscFacets(tid),
    listActivePricingRules(tid),
  ]);
  const rules: PrRule[] = ruleRows.map((r) => ({
    id: r.id, name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));

  return (
    <div>
      <PageHeader title="İşlem Bekleyenler" parent="Bekleme Havuzu" parentHref="/feeds/products" />
      <p className="mb-4 text-sm text-muted-foreground">İşleme alınmış ürünler. Bir siteye açarken kâr marjı, stok, açıklama gibi değişkenler burada tanımlanır (çoğu otomatik dolu).</p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ sold: "no" }} facets={facets} rules={rules} /></CardContent></Card>
    </div>
  );
}
