// Affiliate AI içerik üretimi (ağ): kaynak veriyi toplar → istem → tenant AI modeli → doğrula/temizle → kaydet.
// Kota/maliyet generateText'te (maxAiRequestsPerMonth, AI kullanım logu). Worker'dan da çağrılabilsin diye göreli import.
import { getAffiliateProduct, getAffiliateSettings, getActiveAiConfigForTenant, saveAffiliateContent, getAffiliateContent, getAffiliateApiConfig, type AffiliateContentKind } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { affiliateKindOf, affiliateLinkFor } from "./links";
import {
  pagePrompt, youtubePrompt, normalizePageContent, normalizeYoutubeContent, pageContentUsable, disclosureFor, type ContentSource, type ContentStyle,
} from "./content";
import { maxTokensForWords, timeoutForWords, countWords } from "./articleSettings";

/** Uzunluk seçeneğinin kelime karşılığı (token/zaman bütçesi için). */
const LENGTH_WORDS = { short: 600, normal: 1000, long: 1600 } as const;
/** Gemini 2.5'te düşünme token'ları çıktı sınırından düşer; sınırsız düşünme uzun JSON'u yarıda kesiyordu ("çözümlenemedi"). */
export const CONTENT_THINKING_BUDGET = 2048;

export interface GenerateResult {
  ok: boolean; error?: string; needsForce?: boolean;
  /** Üretilen metnin kelime sayısı (sayfa: inceleme metni; YouTube: seslendirme). */
  words?: number;
}

export async function generateAffiliateContent(tenantId: string, productId: string, lang: string, kind: AffiliateContentKind, opts: { force?: boolean; style?: ContentStyle } = {}): Promise<GenerateResult> {
  const [detail, settings, cfg] = await Promise.all([getAffiliateProduct(tenantId, productId), getAffiliateSettings(tenantId), getActiveAiConfigForTenant(tenantId)]);
  if (!detail) return { ok: false, error: "Ürün bulunamadı." };
  if (!detail.product.title) return { ok: false, error: "Ürün bilgisi henüz toplanmadı." };
  if (!cfg) return { ok: false, error: "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın." };
  if (!opts.force) {
    const cur = await getAffiliateContent(tenantId, productId, lang, kind);
    if (cur?.edited) return { ok: false, needsForce: true, error: "Bu içeriği elle düzenlediniz; yeniden üretmek düzenlemelerinizi siler." };
  }
  const src: ContentSource = { product: detail.product, brandName: detail.brandName, reviews: detail.reviews };
  const tag = detail.platform?.trackingTag || settings.amazonTag;
  let prompt: { system: string; user: string };
  if (kind === "page") prompt = pagePrompt(src, lang, opts.style);
  else {
    const api = await getAffiliateApiConfig(tenantId);
    const link = affiliateLinkFor(detail.product, { amazonTag: tag, awinPublisherId: api.etsy.awinPublisherId, awinEtsyMid: api.etsy.awinEtsyMid, ebayCampaignId: api.ebay.campaignId });
    prompt = youtubePrompt(src, lang, link.url, disclosureFor(lang, affiliateKindOf(detail.product.marketplace)), opts.style);
  }
  let text: string;
  const words = opts.style?.words ?? LENGTH_WORDS[opts.style?.length ?? "normal"];
  // Sayfa içeriği: inceleme metni + öne çıkanlar/artı-eksi/SSS payı. YouTube: konuşma metni uzunluğa göre.
  const maxTokens = kind === "page" ? Math.min(16000, maxTokensForWords(words, lang) + 2500) : (opts.style?.length === "long" ? 9000 : 7000);
  try {
    text = await generateText({ ...cfg, tenantId }, prompt.system, prompt.user, maxTokens, {
      feature: "affiliate-content", json: true, thinkingBudget: CONTENT_THINKING_BUDGET, timeoutMs: timeoutForWords(words + 600),
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI yanıt vermedi." };
  }
  let raw: unknown;
  try { raw = extractJson(text); } catch { return { ok: false, error: "AI yanıtı çözümlenemedi; tekrar deneyin." }; }
  if (kind === "page") {
    const data = normalizePageContent(raw);
    if (!pageContentUsable(data)) return { ok: false, error: "AI içeriği eksik üretti (inceleme ya da artılar boş); tekrar deneyin." };
    await saveAffiliateContent(tenantId, { productId, lang, kind, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false });
    return { ok: true, words: countWords(data.reviewHtml) };
  }
  const data = normalizeYoutubeContent(raw);
  if (!data.title || !data.script.length) return { ok: false, error: "AI video paketini eksik üretti; tekrar deneyin." };
  await saveAffiliateContent(tenantId, { productId, lang, kind, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false });
  return { ok: true, words: countWords(data.script.map((x) => x.voiceover).join(" ")) };
}
