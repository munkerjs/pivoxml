import PageHeader from "@/components/layout/PageHeader";
import { listAffiliateBrands } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AffiliateBrandsManager } from "./AffiliateBrandsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Markalar" };

export default async function AffiliateBrandsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const rows = tid ? await listAffiliateBrands(tid) : [];
  return (
    <div>
      <PageHeader title="Markalar" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Ürün eklerken Amazon&apos;daki marka bilgisi buraya otomatik eklenir. Logo, web sitesi ve açıklama marka sayfalarında kullanılacak.
      </p>
      <AffiliateBrandsManager initialRows={rows} />
    </div>
  );
}
