import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import {
  getAffiliateProduct, listAffiliateCategories, listAffiliateBrands, listAffiliatePlatforms, getAffiliateSettings, listAffiliatePublications,
  listChannelsPage, listAffiliateContents, getAffiliateApiConfig, listAffiliateOffers,
} from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { affiliateKindOf, affiliateLinkFor } from "@/lib/affiliate/links";
import { AffiliateProductDetail } from "./AffiliateProductDetail";
import { ProductSites } from "./ProductSites";
import { ProductOffers, type OfferView } from "./ProductOffers";
import { ContentEditor } from "./ContentEditor";
import { AffiliateVideoSection } from "./AffiliateVideoSection";
import { productLang } from "@/lib/affiliate/content";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Ürün" };

export default async function AffiliateProductPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [detail, categories, brands, platforms, settings, pubs, channels, api] = await Promise.all([
    getAffiliateProduct(tid, id), listAffiliateCategories(tid), listAffiliateBrands(tid), listAffiliatePlatforms(tid), getAffiliateSettings(tid),
    listAffiliatePublications(tid, id), listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate" }), getAffiliateApiConfig(tid),
  ]);
  if (!detail) notFound();
  const p = detail.product;
  const [contents, offers, primary] = await Promise.all([
    listAffiliateContents(tid, id),
    p.primaryId ? Promise.resolve([]) : listAffiliateOffers(tid, id),
    p.primaryId ? getAffiliateProduct(tid, p.primaryId) : Promise.resolve(null),
  ]);
  const sites = channels.rows.filter((c) => c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl }));
  // Ortaklık bağlantısı: Amazon (ülkeye özel kimlik yoksa genel kimlik) / Etsy (Awin) / eBay (EPN). Site × pazaryeri kimliği yayında uygulanır.
  const linkCfg = (amazonTag: string | null | undefined) => ({ amazonTag, awinPublisherId: api.etsy.awinPublisherId, awinEtsyMid: api.etsy.awinEtsyMid, ebayCampaignId: api.ebay.campaignId });
  const link = affiliateLinkFor(p, linkCfg(detail.platform?.trackingTag || settings.amazonTag));
  const offerViews: OfferView[] = offers.map((o) => {
    const l = affiliateLinkFor(o.product, linkCfg(o.platform?.trackingTag || settings.amazonTag));
    return {
      id: o.product.id, title: o.product.title, marketplace: o.product.marketplace, kind: affiliateKindOf(o.product.marketplace),
      image: o.product.images[0] ?? null, sourceUrl: o.product.sourceUrl, link: l.url, linkWarning: l.warning,
      unavailable: !!o.product.unavailableSince, scrapeStatus: o.product.scrapeStatus, scrapeError: o.product.scrapeError, ownPublished: o.ownPublished,
    };
  });
  const ownPublished = pubs.filter((x) => x.status === "published").length;
  return (
    <div>
      <PageHeader title={p.title || p.externalId} parent="Affiliate Ürünler" parentHref="/affiliate/products" />
      <div className="mb-5 space-y-5">
        <ProductSites productId={p.id} ready={!!p.title} sites={sites} pubs={pubs} isOffer={!!p.primaryId} />
        <ProductOffers
          productId={p.id}
          kind={affiliateKindOf(p.marketplace)}
          primary={primary ? { id: primary.product.id, title: primary.product.title } : null}
          offers={offerViews}
          ownPublished={ownPublished}
        />
      </div>
      <AffiliateProductDetail
        detail={detail}
        affiliateUrl={link.url}
        linkWarning={link.warning}
        categories={categories.map((c) => ({ id: c.id, parentId: c.parentId, name: c.name }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        platforms={platforms.map((x) => ({ id: x.id, name: x.name, domain: x.domain, trackingTag: x.trackingTag }))}
      />
      <div className="mt-5">
        <ContentEditor productId={p.id} defaultLang={productLang(p)} contents={contents} />
      </div>
      <div className="mt-5"><AffiliateVideoSection productId={p.id} images={p.images.slice(0, 10)} ownVideos={p.ownVideos ?? []} isOffer={!!p.primaryId} /></div>
    </div>
  );
}
