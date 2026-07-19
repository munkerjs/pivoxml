import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ReconcileReportGrid } from "../ReconcileReportGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Zararına Satılanlar" };

export default async function LossMakingReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  return (
    <div>
      <PageHeader title="Zararına Satılanlar" parent="Raporlar" parentHref="/reports" />
      <p className="mb-4 text-sm text-muted-foreground">Site satış fiyatı, havuz net maliyetinin altında olan ürünler (mevcut marj &lt; 0; son devralma taramasından). Devralınca repricing ile önceliklendirilmeli.</p>
      <Card><CardContent className="pt-4"><ReconcileReportGrid kind="loss" /></CardContent></Card>
    </div>
  );
}
