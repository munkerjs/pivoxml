// Yazıya Pexels stok görseli ekler (ücretsiz; anahtar Entegrasyonlar > blog görsel kartı). Amazon görseli kullanılmaz: kapak Pinterest'e de bu görselle gider.
// Tekrar-güvenli: görseli olan adım/kapak atlanır. Anahtar yoksa yazı görselsiz kalır. Göreli import (worker).
import { getAffiliateArticle, getImageProviderKeysForTenant, saveAffiliateArticle } from "@velocity/db";
import { isArticleKind, normalizeArticleContent, type StockImage } from "./articles";

type Photo = { id: number; photographer: string; photographer_url: string; src: { portrait: string; large: string } };

async function searchPexels(key: string, query: string, orientation: "portrait" | "landscape", used: Set<number>): Promise<StockImage | null> {
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=15&orientation=${orientation}`;
  const res = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const photos = ((await res.json()) as { photos?: Photo[] }).photos ?? [];
  const p = photos.find((x) => !used.has(x.id));
  if (!p) return null;
  used.add(p.id);
  return { url: orientation === "portrait" ? p.src.portrait : p.src.large, credit: p.photographer, creditUrl: p.photographer_url };
}

/** `heroQuery`: yazının kendi kapak sorgusu yoksa kullanılır (liste/rehber yazıları). Dönen: kapak görseli bulundu mu. */
export async function attachStockImages(tenantId: string, articleId: string, heroQuery?: string): Promise<boolean> {
  const a = await getAffiliateArticle(tenantId, articleId);
  if (!a || !isArticleKind(a.kind)) return false;
  const { pexels } = await getImageProviderKeysForTenant(tenantId);
  if (!pexels) return false;
  const content = normalizeArticleContent(a.data, a.kind, a.productIds, a.lang);
  const used = new Set<number>();
  const hq = content.heroQuery || heroQuery || content.steps[content.steps.length - 1]?.imageQuery;
  if (!content.hero && hq) content.hero = await searchPexels(pexels, hq, "portrait", used).catch(() => null);
  for (const st of content.steps) {
    if (!st.image && st.imageQuery) st.image = await searchPexels(pexels, st.imageQuery, "landscape", used).catch(() => null);
  }
  await saveAffiliateArticle(tenantId, {
    id: a.id, kind: a.kind, lang: a.lang, title: a.title, productIds: a.productIds, options: a.options,
    data: content as unknown as Record<string, unknown>, edited: a.edited,
  });
  return !!content.hero;
}
