import { redirect } from "next/navigation";
import { listMasterStockCardsPage, listActivePricingRules } from "@velocity/db";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "../../msc/MscGrid";
import type { PrRule } from "@/lib/msc/pricingRules";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tükenen Manuel Stoklar" };

export default async function ManualStockReport() {
  const gate = await requireModule("msc"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [first, facets, ruleRows] = await Promise.all([
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { exhaustedManualStock: true } }),
    cachedMscFacets(tid),
    listActivePricingRules(tid),
  ]);
  const rules: PrRule[] = ruleRows.map((r) => ({
    id: r.id, name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));

  return (
    <div>
      <PageHeader title="Tükenen Manuel Stoklar" parent="Raporlar" />
      <p className="mb-4 text-sm text-muted-foreground">Manuel veya kilitli ortak stoğu tükenen ürünler ve site ek stoğu tükenen ürünler. Her ürün bir kez listelenir; <strong>Tükenen Stok</strong> sütununda ortak stok veya ilgili siteler gösterilir. Site ek stoğu tükenmiş olsa da tedarikçi stoğu varsa ürün satışta kalabilir. Yayınlanan Ürünler ile aynı filtreleri, sütun ayarlarını, sıralamayı ve toplu işlemleri kullanabilirsiniz.</p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ exhaustedManualStock: true }} facets={facets} rules={rules} /></CardContent></Card>
    </div>
  );
}
