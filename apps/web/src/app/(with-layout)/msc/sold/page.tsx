import { redirect } from "next/navigation";
import { listMasterStockCardsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "../MscGrid";

export const dynamic = "force-dynamic";

export default async function SoldProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const first = await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10, filters: { sold: "yes" } });

  return (
    <div>
      <PageHeader title="Yayınlanan Ürünler" parent="İşlem Bekleyenler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">En az bir aktif sitede yayında olan ürünler. Fiyat/marj değişiklikleri yayındaki sitelere otomatik yansır.</p>
      <Card><CardContent><MscGrid initialData={first} baseFilter={{ sold: "yes" }} /></CardContent></Card>
    </div>
  );
}
