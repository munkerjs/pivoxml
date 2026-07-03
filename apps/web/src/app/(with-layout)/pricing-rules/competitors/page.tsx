import PageHeader from "@/components/layout/PageHeader";
import { CompetitorsView } from "./CompetitorsView";

export const dynamic = "force-dynamic";

export default function CompetitorsPage() {
  return (
    <div>
      <PageHeader title="Rakip Fiyat Takibi" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 text-sm text-muted-foreground">Rakip siteleri selector&apos;larıyla tanımlayın; ürün detayındaki &quot;Rakip Fiyatları&quot; sekmesinden link ekleyin. &quot;Takip Edilen Ürünler&quot;de bizim/rakip fiyatı karşılaştırın; Repricing kuralları fiyatınızı marj tabanı korunarak günceller.</p>
      <CompetitorsView />
    </div>
  );
}
