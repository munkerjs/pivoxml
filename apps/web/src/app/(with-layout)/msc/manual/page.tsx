import { redirect } from "next/navigation";
import { listAllCatalog, getManualSyncSettings, listActivePricingRules, CRON_PRESETS } from "@velocity/db";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import type { PrRule } from "@/lib/msc/pricingRules";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { ManualArea } from "./ManualArea";

export const dynamic = "force-dynamic";

export const metadata = { title: "Manuel Ürünler" };

export default async function ManualProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [facets, catalog, manualSync, ruleRows] = await Promise.all([cachedMscFacets(tid), listAllCatalog(tid), getManualSyncSettings(tid), listActivePricingRules(tid)]);
  const rules: PrRule[] = ruleRows.map((r) => ({
    id: r.id, name: r.name, channelIds: r.channelIds, conditionLogic: r.conditionLogic,
    effectType: r.effectType, effectValue: r.effectValue, priority: r.priority, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  }));

  return (
    <div>
      <PageHeader title="Manuel Ürünler" parent="Ürünler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">
        XML/feed&apos;den gelmeyen, elle açtığınız ürünler. Marka, kategori, stok birimi ve KDV oranlarını
        buradaki sekmelerden yönetir; yeni ürün formunda bu listelerden seçersiniz. Feed senkronları bu kartlara
        <strong> dokunmaz</strong> — fiyatı ve stoğu siz yönetirsiniz.
      </p>
      <ManualArea facets={facets} catalog={catalog} manualSync={manualSync} cronPresets={CRON_PRESETS} rules={rules} />
    </div>
  );
}
