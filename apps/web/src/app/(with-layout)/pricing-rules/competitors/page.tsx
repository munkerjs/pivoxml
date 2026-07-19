import PageHeader from "@/components/layout/PageHeader";
import { CompetitorsView } from "./CompetitorsView";
import { requireModule } from "@/lib/moduleGate";

export const dynamic = "force-dynamic";

export const metadata = { title: "Rakip Fiyat Takibi" };

export default async function CompetitorsPage() {
  const gate = await requireModule("competitor_tracking"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Rakip Fiyat Takibi" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 text-sm text-muted-foreground">Rakip siteleri selector&apos;larıyla tanımlayın; ürün detayındaki &quot;Rakip Fiyatları&quot; sekmesinden link ekleyin. &quot;Takip Edilen Ürünler&quot;de bizim/rakip fiyatı karşılaştırın; Repricing kuralları fiyatınızı marj tabanı korunarak günceller.</p>
      <CompetitorsView />
    </div>
  );
}
