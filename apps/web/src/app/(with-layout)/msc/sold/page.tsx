import { redirect } from "next/navigation";
import { listMasterStockCardsPage, getMscFacets, listActivePricingRules } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "../MscGrid";
import type { PrRule } from "@/lib/msc/pricingRules";

export const dynamic = "force-dynamic";

export default async function SoldProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [first, facets, ruleRows] = await Promise.all([
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { sold: "yes" } }),
    getMscFacets(tid),
    listActivePricingRules(tid),
  ]);
  const rules: PrRule[] = ruleRows.map((r) => ({
    id: r.id, name: r.name, channelId: r.channelId, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));

  return (
    <div>
      <PageHeader title="Yayınlanan Ürünler" parent="İşlem Bekleyenler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">En az bir aktif sitede veya pazaryerinde yayında olan ürünler. Filtrelerden kanala (site/pazaryeri) göre daraltabilirsiniz. Fiyat/marj değişiklikleri yayındaki kanallara otomatik yansır. <strong>İpucu:</strong> Bir satıra <strong>çift tıklayarak</strong> kâr marjını ve tipini hızlıca değiştirebilirsiniz.</p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ sold: "yes" }} facets={facets} rules={rules} /></CardContent></Card>
    </div>
  );
}
