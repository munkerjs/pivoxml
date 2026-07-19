import { redirect } from "next/navigation";
import { suspiciousMscCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { SuspiciousReport } from "./SuspiciousReport";

export const dynamic = "force-dynamic";

export const metadata = { title: "Şüpheli Ürünler" };

export default async function SuspiciousReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const counts = await suspiciousMscCounts(tid);
  return (
    <div>
      <PageHeader title="Şüpheli Ürünler" parent="Raporlar" parentHref="/reports" />
      <p className="mb-4 text-sm text-muted-foreground">Eksik/hatalı olabilecek ürün kartları — her sekme bir kontrol. Buradan düzeltilecek ürünlere hızlıca ulaşın.</p>
      <Card><CardContent><SuspiciousReport counts={counts} /></CardContent></Card>
    </div>
  );
}
