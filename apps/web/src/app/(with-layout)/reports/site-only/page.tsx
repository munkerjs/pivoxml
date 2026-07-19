import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ReconcileReportGrid } from "../ReconcileReportGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Havuzda Olmayanlar" };

export default async function SiteOnlyReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  return (
    <div>
      <PageHeader title="Havuzda Olmayanlar" parent="Raporlar" parentHref="/reports" />
      <p className="mb-4 text-sm text-muted-foreground">Mağazalarınızda satışta olup XML havuzunda karşılığı bulunmayan ürünler (son devralma taramasından). Kaynağı olmadığı için otomatik fiyat/stok yönetilemez — bu ürünleri seçip <strong>manuel ürün</strong> olarak açabilir, böylece fiyat/stok/senkronu sizin sisteminizden yönetebilirsiniz.</p>
      <Card><CardContent className="pt-4"><ReconcileReportGrid kind="siteonly" /></CardContent></Card>
    </div>
  );
}
