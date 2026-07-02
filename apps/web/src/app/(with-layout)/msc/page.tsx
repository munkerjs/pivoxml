import { redirect } from "next/navigation";
import { listMasterStockCardsPage, getMscFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "./MscGrid";

export const dynamic = "force-dynamic";

export default async function MscListPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [first, facets] = await Promise.all([
    listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { sold: "no" } }),
    getMscFacets(tid),
  ]);

  return (
    <div>
      <PageHeader title="İşlem Bekleyenler" parent="Bekleme Havuzu" parentHref="/feeds/products" />
      <p className="mb-4 text-sm text-muted-foreground">İşleme alınmış ürünler. Bir siteye açarken kâr marjı, stok, açıklama gibi değişkenler burada tanımlanır (çoğu otomatik dolu).</p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ sold: "no" }} facets={facets} /></CardContent></Card>
    </div>
  );
}
