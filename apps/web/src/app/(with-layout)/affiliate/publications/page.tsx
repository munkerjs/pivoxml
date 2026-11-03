import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateListFacets, type AffiliateListFacets } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { PublicationsManager } from "./PublicationsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Yayınlar" };

const NO_FACETS: AffiliateListFacets = { marketplaces: [], categories: [], brands: [], sites: [], contentLangs: [] };

export default async function AffiliatePublicationsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const facets = tid ? await getAffiliateListFacets(tid) : NO_FACETS;
  return (
    <div>
      <PageHeader title="Yayınlar" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Affiliate ürünleri WordPress (WooCommerce) sitelerinize <strong>harici ürün</strong> olarak gönderin: ürün sayfasındaki
        “Amazon&apos;dan satın al” butonu Amazon Ortaklık kimliğinizle Amazon&apos;a gider; fiyat gösterilmez. Görseller, kategori,
        marka, teknik özellikler ve videolar gönderilir; inceleme yazısı ve artı/eksi gibi içerikler “İçerikler” adımında üretilince
        aynı yoldan güncellenir. En iyi görünüm için sitede PivoAffiliate teması kullanın.
      </p>
      <PublicationsManager sites={facets.sites.map((s) => ({ id: s.id, name: s.name, storeUrl: s.storeUrl }))} facets={facets} />
    </div>
  );
}
