import { redirect } from "next/navigation";
import { listMasterStockCardsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { MscGrid } from "./MscGrid";

export const dynamic = "force-dynamic";

export default async function MscListPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const first = await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 10 });

  return (
    <div>
      <PageHeader title="Satışa Hazır Ürünler" parent="Ürünler" parentHref="/feeds/products" />
      <p className="mb-4 text-sm text-muted-foreground">Master Stok Kartı&apos;na çevrilmiş ürünler. Bir siteye açarken kâr marjı, stok, açıklama gibi değişkenler burada tanımlanır (çoğu otomatik dolu).</p>
      <Card><CardContent><MscGrid initialData={first} /></CardContent></Card>
    </div>
  );
}
