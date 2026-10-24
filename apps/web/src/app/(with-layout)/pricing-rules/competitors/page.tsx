import PageHeader from "@/components/layout/PageHeader";
import { CompetitorsView } from "./CompetitorsView";
import { requireModule } from "@/lib/moduleGate";

export const dynamic = "force-dynamic";

export const metadata = { title: "Rakip Fiyat Takibi" };

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const gate = await requireModule("competitor_tracking"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Rakip Fiyat Takibi" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">Ürünlerinizin rakip sitelerdeki fiyatını izleyin, nerede pahalı kaldığınızı görün ve isterseniz fiyatınızı kâr tabanınızı koruyarak otomatik ayarlayın.</p>
      <CompetitorsView initialTab={tab} />
    </div>
  );
}
