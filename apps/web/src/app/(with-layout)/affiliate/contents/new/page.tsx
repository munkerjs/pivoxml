import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateListFacets } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { NewContentWizard } from "./NewContentWizard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Yeni İçerik Üret" };

export default async function NewAffiliateContentPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const facets = tid ? await getAffiliateListFacets(tid) : null;
  return (
    <div>
      <PageHeader title="Yeni Üret" parent="Affiliate İçerikler" parentHref="/affiliate/contents" />
      {facets && <NewContentWizard facets={facets} />}
    </div>
  );
}
