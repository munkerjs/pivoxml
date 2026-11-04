// Ürünün içerik/video özeti (sunucu; sayfalar çağırır): ürün içerikleri (sayfa/YouTube, dil başına) + ürünün geçtiği blog yazıları
// + AI video işleri. Salt okunur özet bileşeni `ProductContentSummary` bu biçimi gösterir.
import { listAffiliateContents, listAffiliateArticlesForProduct, listProductVideoJobsFor, type AffiliateArticleBrief, type AffiliateOwnVideo } from "@velocity/db";
import { countWords } from "./articleSettings";

export interface ProductContentSummaryData {
  contents: { id: string; kind: string; lang: string; edited: boolean; words: number; updatedAt: string }[];
  articles: AffiliateArticleBrief[];
  videos: { id: string; status: string; title: string; createdAt: string; published: boolean; durationSec: number | null }[];
}

export async function loadProductContentSummary(tid: string, productId: string, ownVideos: AffiliateOwnVideo[]): Promise<ProductContentSummaryData> {
  const [contents, articles, jobs] = await Promise.all([
    listAffiliateContents(tid, productId), listAffiliateArticlesForProduct(tid, productId), listProductVideoJobsFor(tid, { kind: "affiliate", id: productId }),
  ]);
  const published = new Set(ownVideos.flatMap((v) => (v.kind === "file" ? [v.url] : [])));
  return {
    contents: contents.map((c) => {
      const d = (c.data ?? {}) as Record<string, unknown>;
      const text = c.kind === "page" ? String(d.reviewHtml ?? "") : (Array.isArray(d.script) ? d.script : []).map((x) => String((x as { voiceover?: unknown })?.voiceover ?? "")).join(" ");
      return { id: c.id, kind: c.kind, lang: c.lang, edited: c.edited, words: countWords(text), updatedAt: c.updatedAt.toISOString() };
    }),
    articles,
    videos: jobs.map((j) => ({
      id: j.id, status: j.status, title: j.script.title ?? "", createdAt: new Date(j.createdAt).toISOString(),
      published: !!j.output && published.has(j.output.url), durationSec: j.output?.durationSec ?? null,
    })),
  };
}
