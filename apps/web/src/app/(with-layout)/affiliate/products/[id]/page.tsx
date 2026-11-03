import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateProduct, listAffiliateCategories, listAffiliateBrands, listAffiliatePlatforms, getAffiliateSettings, listAffiliatePublications, listChannelsPage, listAffiliateContents } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { buildAmazonAffiliateUrl } from "@/lib/affiliate/amazon";
import { AffiliateProductDetail } from "./AffiliateProductDetail";
import { ProductSites } from "./ProductSites";
import { ContentEditor } from "./ContentEditor";
import { marketplaceLang } from "@/lib/affiliate/content";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Ürün" };

export default async function AffiliateProductPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [detail, categories, brands, platforms, settings, pubs, channels] = await Promise.all([
    getAffiliateProduct(tid, id), listAffiliateCategories(tid), listAffiliateBrands(tid), listAffiliatePlatforms(tid), getAffiliateSettings(tid),
    listAffiliatePublications(tid, id), listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate" }),
  ]);
  const contents = await listAffiliateContents(tid, id);
  const sites = channels.rows.filter((c) => c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl }));
  if (!detail) notFound();
  // Ülkeye özel kimlik (platform) yoksa hesabın genel Amazon Ortaklık kimliği.
  const tag = detail.platform?.trackingTag || settings.amazonTag;
  const affiliateUrl = buildAmazonAffiliateUrl({ domain: detail.product.marketplace, asin: detail.product.externalId }, tag);
  return (
    <div>
      <PageHeader title={detail.product.title || detail.product.externalId} parent="Affiliate Ürünler" parentHref="/affiliate/products" />
      <div className="mb-5">
        <ProductSites productId={detail.product.id} ready={!!detail.product.title} sites={sites} pubs={pubs} />
      </div>
      <AffiliateProductDetail
        detail={detail}
        affiliateUrl={affiliateUrl}
        hasTag={!!tag}
        categories={categories.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        platforms={platforms.map((p) => ({ id: p.id, name: p.name, domain: p.domain, trackingTag: p.trackingTag }))}
      />
      <div className="mt-5">
        <ContentEditor productId={detail.product.id} defaultLang={marketplaceLang(detail.product.marketplace)} contents={contents} />
      </div>
    </div>
  );
}
