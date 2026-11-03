import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { listMasterStockCardsPage, listActivePricingRules } from "@velocity/db";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "../MscGrid";
import type { PrRule } from "@/lib/msc/pricingRules";

export const dynamic = "force-dynamic";

export const metadata = { title: "Yayınlanan Ürünler" };

export default async function SoldProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  // Vitrin sıralaması seed'i: her sayfa açılışında yeni → liste her ziyarette farklı karışır.
  // SUNUCUDA üretiliyor ve prop olarak geçiyor; client'ta üretilseydi sunucu/istemci farklı
  // değer bulur ve hydration hatası verirdi. Sayfalar arası aynı kalır → sıralama tutarlı.
  const shuffleSeed = randomUUID();
  const [first, facets, ruleRows] = await Promise.all([
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { sold: "yes" }, shuffleSeed }),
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
      <PageHeader title="Yayınlanan Ürünler" parent="İşlem Bekleyenler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">En az bir aktif sitede veya pazaryerinde yayında olan ürünler. <strong>Sıralama:</strong> stoğu olan, markası tanımlı ve fiyatı makul aralıkta olan ürünler en üstte ve her ziyarette karışık gelir; <strong>stoksuzlar her zaman en sonda</strong>. Bir sütun başlığına tıklarsanız bu sıralama devre dışı kalır. Filtrelerden kanala (site/pazaryeri) göre daraltabilirsiniz. Fiyat/marj değişiklikleri yayındaki kanallara otomatik yansır. <strong>İpucu:</strong> Bir satıra <strong>çift tıklayarak</strong> kâr marjını ve tipini hızlıca değiştirebilirsiniz.</p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ sold: "yes" }} facets={facets} rules={rules} shuffleSeed={shuffleSeed} /></CardContent></Card>
    </div>
  );
}
