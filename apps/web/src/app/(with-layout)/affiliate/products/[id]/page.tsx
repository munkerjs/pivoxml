import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateProduct, listAffiliateCategories, listAffiliateBrands, listAffiliatePlatforms, getAffiliateSettings } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { buildAmazonAffiliateUrl } from "@/lib/affiliate/amazon";
import { AffiliateProductDetail } from "./AffiliateProductDetail";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Ürün" };

export default async function AffiliateProductPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [detail, categories, brands, platforms, settings] = await Promise.all([
    getAffiliateProduct(tid, id), listAffiliateCategories(tid), listAffiliateBrands(tid), listAffiliatePlatforms(tid), getAffiliateSettings(tid),
  ]);
  if (!detail) notFound();
  // Ülkeye özel kimlik (platform) yoksa hesabın genel Amazon Ortaklık kimliği.
  const tag = detail.platform?.trackingTag || settings.amazonTag;
  const affiliateUrl = buildAmazonAffiliateUrl({ domain: detail.product.marketplace, asin: detail.product.externalId }, tag);
  return (
    <div>
      <PageHeader title={detail.product.title || detail.product.externalId} parent="Affiliate Ürünler" parentHref="/affiliate/products" />
      <AffiliateProductDetail
        detail={detail}
        affiliateUrl={affiliateUrl}
        hasTag={!!tag}
        categories={categories.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        platforms={platforms.map((p) => ({ id: p.id, name: p.name, domain: p.domain, trackingTag: p.trackingTag }))}
      />
    </div>
  );
}
