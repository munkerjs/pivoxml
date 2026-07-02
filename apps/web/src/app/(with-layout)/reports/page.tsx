import { redirect } from "next/navigation";
import { Gauge } from "lucide-react";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function ReportsOverviewPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  return (
    <div>
      <PageHeader title="Genel Bakış" parent="Raporlar" />
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
          <Gauge className="size-10" />
          <div className="text-base font-medium text-foreground">Genel Bakış yakında</div>
          <p className="max-w-md text-sm">Ciro, kâr, sipariş ve ürün hareketlerini tek ekranda özetleyen kontrol paneli üzerinde çalışıyoruz.</p>
        </CardContent>
      </Card>
    </div>
  );
}
