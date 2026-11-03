import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateListFacets } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AffiliateCategoriesManager } from "./AffiliateCategoriesManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Kategoriler" };

export default async function AffiliateCategoriesPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const facets = tid ? await getAffiliateListFacets(tid) : null;
  return (
    <div>
      <PageHeader title="Kategoriler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Affiliate sitelerinizin kategori ağacı. Ürün eklerken Amazon&apos;daki kategori yolu buraya otomatik eklenir; adlarını,
        hiyerarşisini ve açıklamalarını düzenleyebilirsiniz. Bir kategori silinince ürünleri kategorisiz kalır, alt kategorileri üst seviyeye çıkar.
      </p>
      {facets && <AffiliateCategoriesManager initialFacets={facets} />}
    </div>
  );
}
