import { redirect } from "next/navigation";
import { listMasterStockCardsPage, getMscFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "../MscGrid";
import { NewManualButton } from "./NewManualButton";

export const dynamic = "force-dynamic";

export default async function ManualProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [first, facets] = await Promise.all([
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { source: "manual" } }),
    getMscFacets(tid),
  ]);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Manuel Ürünler" parent="Ürünler" parentHref="/msc" />
        <NewManualButton />
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        XML/feed&apos;den gelmeyen, elle açtığınız ürünler. Tek merkezden tanımlayıp istediğiniz siteye yayınlarsınız;
        fiyat motoru (maliyet + marj + KDV) ve yayınlama aynen çalışır. Feed senkronları bu kartlara <strong>dokunmaz</strong> —
        fiyatı ve stoğu siz yönetirsiniz.
      </p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ source: "manual" }} facets={facets} /></CardContent></Card>
    </div>
  );
}
