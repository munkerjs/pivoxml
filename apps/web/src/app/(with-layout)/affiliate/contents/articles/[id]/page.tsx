import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateArticle, getAffiliateProductBriefs, listAffiliateArticlePublications, getAffiliateListFacets, affiliateWooIdsFor } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { normalizeArticleContent, isArticleKind, ARTICLE_KIND_LABEL } from "@/lib/affiliate/articles";
import { ArticleEditor } from "./ArticleEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate İçerik" };

export default async function AffiliateArticlePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ siteler?: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const { id } = await params;
  const { siteler } = await searchParams;
  const tid = await currentTenantId();
  if (!tid || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const article = await getAffiliateArticle(tid, id);
  if (!article || !isArticleKind(article.kind)) notFound();
  const [briefs, pubs, facets] = await Promise.all([
    getAffiliateProductBriefs(tid, article.productIds), listAffiliateArticlePublications(tid, id), getAffiliateListFacets(tid),
  ]);
  // Önizleme: hangi ürün hangi sitede yayında (kısa kod ürün kutusu yalnız onlarda çıkar).
  const wooBySite: Record<string, Record<string, number>> = {};
  for (const s of facets.sites) wooBySite[s.id] = await affiliateWooIdsFor(tid, s.id, article.productIds);
  const preselect = (siteler ?? "").split(",").filter((x) => facets.sites.some((s) => s.id === x));
  return (
    <div>
      <PageHeader title={article.title || ARTICLE_KIND_LABEL[article.kind]} parent="Affiliate İçerikler" parentHref="/affiliate/contents" />
      <ArticleEditor
        article={{ id: article.id, kind: article.kind, lang: article.lang, productIds: article.productIds, edited: article.edited, model: article.model, updatedAt: article.updatedAt.toISOString(), options: article.options }}
        initial={normalizeArticleContent(article.data, article.kind, article.productIds, article.lang)}
        products={briefs.map((b) => ({ id: b.id, title: b.title, image: b.image, marketplace: b.marketplace }))}
        sites={facets.sites.map((s) => ({ id: s.id, name: s.name, lang: s.lang }))}
        publications={pubs.map((p) => ({ channelId: p.channelId, channelName: p.channelName, status: p.status, link: p.link, wpPostId: p.wpPostId, lastError: p.lastError, publishedAt: p.publishedAt?.toISOString() ?? null }))}
        wooBySite={wooBySite}
        preselectSites={preselect}
      />
    </div>
  );
}
