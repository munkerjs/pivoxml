import { redirect } from "next/navigation";
import { listActivePricingRules, listMasterStockCardsPage } from "@velocity/db";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import type { PrRule } from "@/lib/msc/pricingRules";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Unlink } from "lucide-react";
import { MscGrid } from "../../msc/MscGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Bağlantısız Yayınlar" };

/**
 * Sitede AKTİF (yayında) olup hiçbir XML/tedarikçi feed'ine bağlı OLMAYAN ürünler.
 * Filtre = sold:"yes" (aktif bir kanalda canlı) + source:"manual" (source_feed_product_id ve feed_id ikisi de NULL).
 * Bu ürünlerin fiyat/stoğu feed senkronundan GÜNCELLENMEZ — elle yönetilir; riskli olduğu için ayrı listelenir.
 */
export default async function UnlinkedPublishedPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");

  const [facets, ruleRows, count] = await Promise.all([
    cachedMscFacets(tid),
    listActivePricingRules(tid),
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { source: "manual", sold: "yes" } }),
  ]);
  const rules: PrRule[] = ruleRows.map((r) => ({
    id: r.id, name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));

  return (
    <div>
      <PageHeader title="Bağlantısız Yayınlar" parent="Raporlar" parentHref="/reports" />

      <Card className={`mb-4 ${count.total > 0 ? "border-amber-500/40 bg-amber-500/5" : ""}`}>
        <CardContent className="flex items-start gap-3 py-4 text-sm">
          <Unlink className={`mt-0.5 size-5 shrink-0 ${count.total > 0 ? "text-amber-600" : "text-muted-foreground"}`} />
          <div>
            <p>
              Sitede <strong>aktif (yayında)</strong> olup hiçbir <strong>XML/tedarikçi feed&apos;ine bağlı olmayan</strong> ürünler.
              Bu ürünlerin fiyat ve stoğu feed senkronundan <strong>otomatik güncellenmez</strong> — elle yönetilir.
              {count.total > 0
                ? <> Şu an <strong className="tabular-nums">{count.total.toLocaleString("tr-TR")}</strong> ürün bu durumda.</>
                : <> Şu an bu durumda ürün yok.</>}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Bir feed&apos;e bağlamak isterseniz ürünü XML eşleştirmesiyle yeniden içe aktarabilir; kalmasını isterseniz
              fiyat/stoğunu bu ekrandan takip edebilirsiniz.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card><CardContent><MscGrid baseFilter={{ source: "manual", sold: "yes" }} facets={facets} rules={rules} /></CardContent></Card>
    </div>
  );
}
