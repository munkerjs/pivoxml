import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import {
  getAffiliateArticle, getAffiliateProductBriefs, listAffiliateArticlePublications, getAffiliateListFacets, affiliateWooIdsFor,
  getAffiliateProduct, getProductVideoJob,
} from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { normalizeArticleContent, isArticleKind, ARTICLE_KIND_LABEL } from "@/lib/affiliate/articles";
import { normalizeArticleSettings } from "@/lib/affiliate/articleSettings";
import { articleVideoRef } from "@/lib/affiliate/articleVideo";
import { ArticleEditor } from "./ArticleEditor";
import { ArticleVideoPanel } from "./ArticleVideoPanel";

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
  const mainId = article.productIds[0] ?? null;
  const ref = articleVideoRef(article.options);
  const [briefs, pubs, facets, main, job] = await Promise.all([
    getAffiliateProductBriefs(tid, article.productIds), listAffiliateArticlePublications(tid, id), getAffiliateListFacets(tid),
    mainId ? getAffiliateProduct(tid, mainId) : Promise.resolve(null),
    ref?.jobId ? getProductVideoJob(tid, ref.jobId) : Promise.resolve(null),
  ]);
  // Önizleme: hangi ürün hangi sitede yayında (kısa kod ürün kutusu yalnız onlarda çıkar).
  const wooBySite: Record<string, Record<string, number>> = {};
  for (const s of facets.sites) wooBySite[s.id] = await affiliateWooIdsFor(tid, s.id, article.productIds);
  const preselect = (siteler ?? "").split(",").filter((x) => facets.sites.some((s) => s.id === x));
  const content = normalizeArticleContent(article.data, article.kind, article.productIds, article.lang);
  const settings = normalizeArticleSettings(article.options, article.kind);
  const specs: Record<string, { name: string; value: string }[]> = mainId && main?.product.specs?.length ? { [mainId]: main.product.specs } : {};
  const previewVideo = job?.status === "done" && job.output ? { url: job.output.url, poster: job.output.poster ?? null, ...(job.script.title ? { title: job.script.title } : {}) } : null;
  return (
    <div>
      <PageHeader title={article.title || ARTICLE_KIND_LABEL[article.kind]} parent="Affiliate İçerikler" parentHref="/affiliate/contents" />
      <ArticleEditor
        article={{ id: article.id, kind: article.kind, lang: article.lang, productIds: article.productIds, edited: article.edited, model: article.model, updatedAt: article.updatedAt.toISOString(), options: article.options }}
        initial={content}
        products={briefs.map((b) => ({ id: b.id, title: b.title, image: b.image, marketplace: b.marketplace }))}
        sites={facets.sites.map((s) => ({ id: s.id, name: s.name, lang: s.lang }))}
        publications={pubs.map((p) => ({ channelId: p.channelId, channelName: p.channelName, status: p.status, link: p.link, wpPostId: p.wpPostId, lastError: p.lastError, publishedAt: p.publishedAt?.toISOString() ?? null }))}
        wooBySite={wooBySite}
        preselectSites={preselect}
        settings={settings}
        specs={specs}
        previewVideo={previewVideo}
        videoPanel={
          <ArticleVideoPanel
            articleId={article.id} lang={article.lang} mainProductId={main && !main.product.primaryId ? mainId : null}
            images={(main?.product.images ?? []).slice(0, 10)} ownVideos={main?.product.ownVideos ?? []}
            initialJob={job} youtube={content.youtube} hasLiveSite={pubs.some((p) => p.wpPostId && (p.status === "published" || p.status === "draft"))}
          />
        }
      />
    </div>
  );
}
