import PageHeader from "@/components/layout/PageHeader";
import { Targets } from "./Targets";
import { Rules } from "./Rules";

export const dynamic = "force-dynamic";

export default function CompetitorsPage() {
  return (
    <div>
      <PageHeader title="Rakip Fiyat Takibi" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 text-sm text-muted-foreground">Rakip siteleri selector&apos;larıyla tanımlayın; ürün detayındaki &quot;Rakip Fiyatları&quot; sekmesinden link ekleyin. Repricing kuralları rakip fiyatına göre satış fiyatınızı marj tabanı korunarak günceller.</p>
      <Targets />
      <div className="mt-8"><Rules /></div>
    </div>
  );
}
