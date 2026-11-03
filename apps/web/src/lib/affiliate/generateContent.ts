// Affiliate AI içerik üretimi (ağ): kaynak veriyi toplar → istem → tenant AI modeli → doğrula/temizle → kaydet.
// Kota/maliyet generateText'te (maxAiRequestsPerMonth, AI kullanım logu). Worker'dan da çağrılabilsin diye göreli import.
import { getAffiliateProduct, getAffiliateSettings, getActiveAiConfigForTenant, saveAffiliateContent, getAffiliateContent, getAffiliateApiConfig, type AffiliateContentKind } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { affiliateKindOf, affiliateLinkFor } from "./links";
import {
  pagePrompt, youtubePrompt, normalizePageContent, normalizeYoutubeContent, pageContentUsable, disclosureFor, type ContentSource, type ContentStyle,
} from "./content";

export interface GenerateResult { ok: boolean; error?: string; needsForce?: boolean }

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
  try {
    text = await generateText({ ...cfg, tenantId }, prompt.system, prompt.user, kind === "page" ? (opts.style?.length === "long" ? 10000 : 7000) : (opts.style?.length === "long" ? 7000 : 5000), { feature: "affiliate-content", json: true });
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI yanıt vermedi." };
  }
  let raw: unknown;
  try { raw = extractJson(text); } catch { return { ok: false, error: "AI yanıtı çözümlenemedi; tekrar deneyin." }; }
  if (kind === "page") {
    const data = normalizePageContent(raw);
    if (!pageContentUsable(data)) return { ok: false, error: "AI içeriği eksik üretti (inceleme ya da artılar boş); tekrar deneyin." };
    await saveAffiliateContent(tenantId, { productId, lang, kind, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false });
  } else {
    const data = normalizeYoutubeContent(raw);
    if (!data.title || !data.script.length) return { ok: false, error: "AI video paketini eksik üretti; tekrar deneyin." };
    await saveAffiliateContent(tenantId, { productId, lang, kind, data: data as unknown as Record<string, unknown>, model: cfg.modelId, edited: false });
  }
  return { ok: true };
}
