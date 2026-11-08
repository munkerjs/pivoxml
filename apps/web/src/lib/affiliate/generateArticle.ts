// Affiliate blog yazısı üretimi (ağ): ürün verilerini toplar → istem (articles.ts + articleSettings.ts, SAF) → tenant AI →
// doğrula/temizle → affiliate_articles'a kaydeder (ayarlar options'ta; kelime sayısı data.wordCount). Kota/maliyet generateText'te
// (maxAiRequestsPerMonth, AI kullanım logu; feature "affiliate-content"). Teklif ürünleri (başka ürünün platform düğmesi) içerik
// kaynağı olamaz → ana ürün seçilmeli. Yazıya YouTube senaryosu (`generateArticleYoutube`) ayrı istekle eklenir (data.youtube).
// Worker'dan da çağrılabilsin diye göreli import.
import { getAffiliateProduct, getActiveAiConfigForTenant, getAffiliateArticle, saveAffiliateArticle, getAffiliateSettings, getAffiliateApiConfig, getAffiliateProductBriefs } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { disclosureFor, normalizeYoutubeContent, type ContentSource, type ContentLength } from "./content";
import {
  articlePrompt, articleYoutubePrompt, normalizeArticleContent, articleContentUsable, NEW_CONTENT_TYPES, isContentLang, isArticleKind,
  type ArticleKind, type ArticleOptions,
} from "./articles";
import { normalizeArticleSettings, maxTokensForWords, timeoutForWords, wordFit } from "./articleSettings";
import { affiliateKindOf, affiliateLinkFor } from "./links";
import { CONTENT_THINKING_BUDGET } from "./generateContent";
import { attachStockImages } from "./stockImages";

export interface GenerateArticleResult {
  ok: boolean; id?: string; error?: string; needsForce?: boolean;
  /** Üretilen yazının gerçek kelime sayısı ve hedef. */
  words?: number; targetWords?: number;
  /** Hedefe uyum: ok / short / long (±%25-35). */
  fit?: "ok" | "short" | "long";
}

export async function generateAffiliateArticle(tenantId: string, input: {
  id?: string; kind: ArticleKind; lang: string; productIds: string[]; options: ArticleOptions; force?: boolean;
}): Promise<GenerateArticleResult> {
  const type = NEW_CONTENT_TYPES.find((t) => t.key === input.kind);
  if (!type || type.output !== "post" || !isArticleKind(input.kind)) return { ok: false, error: "Geçersiz içerik türü." };
  if (!isContentLang(input.lang)) return { ok: false, error: "Geçersiz dil." };
  const ids = [...new Set(input.productIds)];
  // Tekli inceleme yazısı tek ürünle üretilir (sihirbaz ürün başına ayrı çağırır).
  const [min, max] = type.multi ? [type.min, type.max] : [1, 1];
  if (ids.length < min || ids.length > max) return { ok: false, error: `${type.label} için ${min === max ? min : `${min}–${max}`} ürün seçin.` };
  const cur = input.id ? await getAffiliateArticle(tenantId, input.id) : null;
  if (input.id && !cur) return { ok: false, error: "İçerik bulunamadı." };
  if (cur?.edited && !input.force) return { ok: false, needsForce: true, error: "Bu içeriği elle düzenlediniz; yeniden üretmek düzenlemelerinizi siler." };
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) return { ok: false, error: "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın." };
  const sources: ContentSource[] = [];
  for (const id of ids) {
    const d = await getAffiliateProduct(tenantId, id);
    if (!d) return { ok: false, error: "Seçili ürünlerden biri bulunamadı." };
    if (!d.product.title) return { ok: false, error: `${d.product.externalId}: ürün bilgisi henüz toplanmadı.` };
    if (d.product.primaryId) return { ok: false, error: `“${d.product.title.slice(0, 60)}” başka bir ürünün teklifi; içerik için ana ürünü seçin.` };
    sources.push({ product: d.product, brandName: d.brandName, reviews: d.reviews });
  }
  const settings = normalizeArticleSettings(input.options, input.kind);
  const year = input.options.year ?? settings.year ?? new Date().getFullYear();
  const prompt = articlePrompt(input.kind, sources, input.lang, { ...settings, year });
  let text: string;
  try {
    text = await generateText({ ...cfg, tenantId }, prompt.system, prompt.user, maxTokensForWords(settings.words, input.lang), {
      feature: "affiliate-content", json: true, thinkingBudget: CONTENT_THINKING_BUDGET, timeoutMs: timeoutForWords(settings.words),
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI yanıt vermedi." };
  }
  let raw: unknown;
  try { raw = extractJson(text); } catch { return { ok: false, error: "AI yanıtı çözümlenemedi (çıktı yarıda kesilmiş olabilir); tekrar deneyin ya da kelime hedefini düşürün." }; }
  const data = normalizeArticleContent(raw, input.kind, ids, input.lang);
  // Yeniden üretimde mevcut YouTube senaryosu korunur (ayrı istekle üretilir).
  const prevYt = cur ? normalizeArticleContent(cur.data, input.kind, ids, input.lang).youtube : null;
  if (prevYt) data.youtube = prevYt;
  const bad = articleContentUsable(data, input.kind, ids.length, settings);
  if (bad) return { ok: false, error: `AI içeriği eksik üretti (${bad}); tekrar deneyin.` };
  // Ayarlar + yazıya bağlı video bilgisi (varsa) options'ta.
  const prevVideo = (cur?.options as Record<string, unknown> | undefined)?.video;
  const options = { ...settings, year, ...(prevVideo ? { video: prevVideo } : {}) } as Record<string, unknown>;
  const saved = await saveAffiliateArticle(tenantId, {
    id: input.id, kind: input.kind, lang: input.lang, title: data.title, productIds: ids,
    options, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false,
  });
  if (input.kind === "project") await attachStockImages(tenantId, saved.id).catch(() => {});
  return { ok: true, id: saved.id, words: data.wordCount, targetWords: settings.words, fit: wordFit(data.wordCount, settings.words) };
}

/**
 * Yazı için YouTube senaryosu (başlık, açıklama + ortaklık bildirimi + ilk ürünün ortaklık linki, etiketler, bölümler, seslendirme).
 * Yazının içeriğinden üretilir (yazı zaten güvenli modda); `data.youtube`'a yazılır, elle düzenleme işaretine dokunmaz.
 */
export async function generateArticleYoutube(tenantId: string, articleId: string, length: ContentLength = "normal"): Promise<{ ok: boolean; error?: string; words?: number }> {
  const a = await getAffiliateArticle(tenantId, articleId);
  if (!a || !isArticleKind(a.kind)) return { ok: false, error: "İçerik bulunamadı." };
  const cfg = await getActiveAiConfigForTenant(tenantId);
  if (!cfg) return { ok: false, error: "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın." };
  const content = normalizeArticleContent(a.data, a.kind, a.productIds, a.lang);
  if (!content.title) return { ok: false, error: "Önce yazıyı üretin." };
  const briefs = await getAffiliateProductBriefs(tenantId, a.productIds);
  const names = Object.fromEntries(briefs.map((b) => [b.id, b.title]));
  const kinds = new Set(briefs.map((b) => affiliateKindOf(b.marketplace)));
  const disclosure = [kinds.has("amazon") ? disclosureFor(a.lang, "amazon") : "", (kinds.has("etsy") || kinds.has("ebay")) ? disclosureFor(a.lang, "etsy") : ""].filter(Boolean).join(" ");
  // Açıklamadaki bağlantı: yazının ana (ilk) ürününün ortaklık linki.
  let link = "";
  const main = a.productIds[0] ? await getAffiliateProduct(tenantId, a.productIds[0]) : null;
  if (main) {
    const [settings, api] = await Promise.all([getAffiliateSettings(tenantId), getAffiliateApiConfig(tenantId)]);
    link = affiliateLinkFor(main.product, {
      amazonTag: main.platform?.trackingTag || settings.amazonTag, awinPublisherId: api.etsy.awinPublisherId, awinEtsyMid: api.etsy.awinEtsyMid, ebayCampaignId: api.ebay.campaignId,
    }).url;
  }
  const tone = typeof (a.options as Record<string, unknown>)?.tone === "string" ? String((a.options as Record<string, unknown>).tone) : undefined;
  const p = articleYoutubePrompt(content, a.kind, names, a.lang, link, disclosure, length, tone);
  let text: string;
  try {
    text = await generateText({ ...cfg, tenantId }, p.system, p.user, length === "long" ? 9000 : 7000, { feature: "affiliate-content", json: true, thinkingBudget: CONTENT_THINKING_BUDGET, timeoutMs: 150_000 });
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI yanıt vermedi." };
  }
  let raw: unknown;
  try { raw = extractJson(text); } catch { return { ok: false, error: "AI yanıtı çözümlenemedi; tekrar deneyin." }; }
  const yt = normalizeYoutubeContent(raw);
  if (!yt.title || !yt.script.length) return { ok: false, error: "AI video senaryosunu eksik üretti; tekrar deneyin." };
  const data = { ...content, youtube: yt };
  await saveAffiliateArticle(tenantId, {
    id: a.id, kind: a.kind, lang: a.lang, title: a.title, productIds: a.productIds, options: a.options,
    data: data as unknown as Record<string, unknown>, edited: a.edited,
  });
  return { ok: true, words: yt.script.reduce((n, s) => n + s.voiceover.split(/\s+/).filter(Boolean).length, 0) };
}
