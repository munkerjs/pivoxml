import { redirect } from "next/navigation";
import { getMscFacets, listAllCatalog, getManualSyncSettings, CRON_PRESETS } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { ManualArea } from "./ManualArea";

export const dynamic = "force-dynamic";

export default async function ManualProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [facets, catalog, manualSync] = await Promise.all([getMscFacets(tid), listAllCatalog(tid), getManualSyncSettings(tid)]);

  return (
    <div>
      <PageHeader title="Manuel Ürünler" parent="Ürünler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">
        XML/feed&apos;den gelmeyen, elle açtığınız ürünler. Marka, kategori, stok birimi ve KDV oranlarını
        buradaki sekmelerden yönetir; yeni ürün formunda bu listelerden seçersiniz. Feed senkronları bu kartlara
        <strong> dokunmaz</strong> — fiyatı ve stoğu siz yönetirsiniz.
      </p>
      <ManualArea facets={facets} catalog={catalog} manualSync={manualSync} cronPresets={CRON_PRESETS} />
    </div>
  );
}
