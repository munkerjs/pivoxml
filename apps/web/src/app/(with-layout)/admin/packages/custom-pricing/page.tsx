import { getCustomPricing } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { CustomPricingForm } from "./CustomPricingForm";

export const dynamic = "force-dynamic";

export default async function CustomPricingPage() {
  await requirePlatformAdmin();
  const cfg = await getCustomPricing();
  return (
    <div>
      <PageHeader title="Özel Paket Birim Fiyatları" parent="Paketler" parentHref="/admin/packages" />
      <p className="mb-4 text-sm text-muted-foreground">
        Müşteri, fiyatlandırma sayfasındaki &quot;Kendi Paketini Oluştur&quot; ile limitleri seçer; aylık tutar buradaki birim fiyatlarla hesaplanır.
      </p>
      <Card><CardContent className="pt-6"><CustomPricingForm initial={cfg} /></CardContent></Card>
    </div>
  );
}
