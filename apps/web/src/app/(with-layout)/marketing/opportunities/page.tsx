import { redirect } from "next/navigation";
import { getOpportunityWeights } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { OpportunitiesTabs } from "./OpportunitiesTabs";

export const dynamic = "force-dynamic";

export const metadata = { title: "Potansiyel Ürünler" };

export default async function OpportunitiesPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const weights = await getOpportunityWeights(tid);
  return (
    <div>
      <PageHeader title="Potansiyel Ürünler" parent="Pazarlama" />
      <p className="mb-4 text-sm text-muted-foreground">Havuzdaki ürünleri kategori kategori analiz et; karışık ya da niş bir mağaza için seç, ayıkla ve tek tıkla kategori ağacı + markalarla siteye kur.</p>
      <OpportunitiesTabs initialWeights={weights} />
    </div>
  );
}
