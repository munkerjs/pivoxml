import { redirect } from "next/navigation";
import { getOpportunityWeights } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { OpportunitiesClient } from "./OpportunitiesClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Potansiyel Ürünler" };

export default async function OpportunitiesPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const weights = await getOpportunityWeights(tid);
  return (
    <div>
      <PageHeader title="Potansiyel Ürünler" parent="Pazarlama" />
      <p className="mb-4 text-sm text-muted-foreground">Havuzdaki ürünleri satılabilirlik skoruna göre keşfet, hedef marjını belirle ve seçtiğin seti tek tıkla bir siteye kur.</p>
      <OpportunitiesClient initialWeights={weights} />
    </div>
  );
}
