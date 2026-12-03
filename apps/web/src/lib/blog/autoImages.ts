// Blog Otopilotu görselleri (worker-güvenli: GÖRELİ import). Öne çıkan görsel + 2 içerik görseli üretir, sitenin medya
// kütüphanesine yükler. Sağlayıcı sırası: öne çıkan → Gemini (ürün fotoğrafı referanslı) → Cloudflare (ücretsiz, yalnız tarif) →
// ürünün sitedeki ana görseli; içerik → Cloudflare (ücretsiz) → Gemini → Pexels stok fotoğrafı. Biri olmazsa yazı görselsiz DEĞİL,
// eldeki ile sürer; hiçbiri yazıyı durdurmaz. Görsellerde yazı/logo/marka istenmez (Merchant + marka hakları).
import { getCloudflareAiCreds, getImageProviderKeysForTenant, logAiUsage, type ActiveAiConfig, type ChannelCredentials } from "@velocity/db";
import { generateText } from "../ai/generate";
import { callCloudflare } from "../imageStudio/ai";
import { safeFetch } from "../safeFetch";
import { wooRequest, wpV2Request } from "../woo/client";

export interface WpImage { mediaId: number; url: string; alt: string; source: "gemini" | "cloudflare" | "product" | "pexels" }
export interface ProductImage { id: number | null; src: string }

/** Ürünün sitedeki ana görseli (Woo REST, yalnız okur). Varyasyonsa ana ürünün görseline düşmez; görselsizse null. */
export async function wooProductImage(cred: ChannelCredentials, wooId: number): Promise<ProductImage | null> {
  try {
    const r = await wooRequest(cred, `/products/${wooId}?_fields=images`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { images?: { id?: number; src?: string }[] };
    const im = j.images?.[0];
    return im?.src ? { id: Number(im.id) || null, src: String(im.src) } : null;
  } catch { return null; }
}

async function pushToWp(cred: ChannelCredentials, buf: Uint8Array, contentType: string, alt: string): Promise<{ mediaId: number; url: string } | null> {
  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const safe = (alt || "gorsel").toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "gorsel";
  const res = await wpV2Request(cred, "/media", { method: "POST", headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${safe}-${Date.now()}.${ext}"` }, body: buf as unknown as BodyInit });
  if (!res.ok) return null;
  const m = (await res.json()) as { id?: number; source_url?: string };
  const mediaId = Number(m.id);
  if (!mediaId) return null;
  await wpV2Request(cred, `/media/${mediaId}`, { method: "POST", body: JSON.stringify({ alt_text: alt.slice(0, 200) }) }).catch(() => undefined);
  return { mediaId, url: String(m.source_url ?? "") };
}

async function gemini(tenantId: string, key: string, prompt: string, ref: Buffer | null, refType: string): Promise<{ buf: Buffer; type: string } | null> {
  const parts: unknown[] = [];
  if (ref) parts.push({ inlineData: { mimeType: refType, data: ref.toString("base64") } });
  parts.push({ text: prompt });
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE"] } }), signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const j = (await res.json()) as { usageMetadata?: Record<string, number>; candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[] };
  const um = j.usageMetadata ?? {};
  void logAiUsage({ tenantId, feature: "blog_image", provider: "gemini", modelId: "gemini-2.5-flash-image", inputTokens: um.promptTokenCount ?? 0, outputTokens: (um.candidatesTokenCount ?? 0) + (um.thoughtsTokenCount ?? 0) }).catch(() => {});
  const inline = j.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data)?.inlineData;
  return inline?.data ? { buf: Buffer.from(inline.data, "base64"), type: inline.mimeType || "image/png" } : null;
}

const NO_TEXT = "Absolutely no text, letters, numbers, captions, watermarks, logos or brand names anywhere in the image.";

/** Yazı için İngilizce görsel tarifleri (öne çıkan + içerik), tek AI çağrısı. Olmazsa başlıktan basit tarif. */
async function scenePrompts(cfg: ActiveAiConfig, title: string, productName: string, headings: string[]): Promise<{ featured: string; inline: string[] }> {
  const fallback = { featured: `Editorial photo for a blog article titled "${title}", featuring ${productName} in a realistic everyday setting`, inline: headings.map((h) => `Editorial photo illustrating "${h}" for an article about ${productName}`) };
  try {
    const raw = await generateText(cfg, "You write short English image prompts for photorealistic blog images. Return JSON only.",
      `Article title (Turkish): "${title}". Product: "${productName}". Section headings (Turkish): ${JSON.stringify(headings)}.\nReturn {"featured": string, "inline": string[]} — one prompt for the cover image (the product in a realistic use setting) and one per heading (a scene that illustrates that section). Each prompt max 40 words, photorealistic, natural light, consistent style. Do not mention any brand or logo.`,
      700, { json: true });
    const j = JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim()) as { featured?: unknown; inline?: unknown };
    const featured = typeof j.featured === "string" && j.featured.trim() ? j.featured.trim() : fallback.featured;
    const inline = Array.isArray(j.inline) ? j.inline.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, headings.length) : [];
    return { featured, inline: inline.length === headings.length ? inline : fallback.inline };
  } catch { return fallback; }
}

export interface BlogImagesResult { featured: WpImage | null; inline: { heading: string; image: WpImage }[]; notes: string[] }

/**
 * Yazının görsellerini üretip siteye yükler. `headings` = içerik görselinin altına gireceği H2'ler.
 * Hata fırlatmaz; neyin olmadığını `notes` ile söyler.
 */
export async function makeBlogImages(input: { tenantId: string; cfg: ActiveAiConfig; cred: ChannelCredentials; title: string; productName: string; product: ProductImage | null; headings: string[] }): Promise<BlogImagesResult> {
  const notes: string[] = [];
  const [keys, cf] = await Promise.all([getImageProviderKeysForTenant(input.tenantId).catch(() => null), getCloudflareAiCreds(input.tenantId).catch(() => null)]);
  const prompts = await scenePrompts(input.cfg, input.title, input.productName, input.headings);
  let ref: { buf: Buffer; type: string } | null = null;
  if (input.product?.src && keys?.gemini) {
    try {
      const r = await safeFetch(input.product.src, { signal: AbortSignal.timeout(20_000) });
      const t = r.headers.get("content-type") || "image/jpeg";
      if (r.ok && t.startsWith("image/")) ref = { buf: Buffer.from(await r.arrayBuffer()), type: t };
    } catch { /* referans yok → yalnız tarif */ }
  }

  const viaGemini = async (prompt: string, withRef: boolean) => {
    if (!keys?.gemini) return null;
    const p = withRef && ref ? `Keep the product from the reference photo faithful (shape, colours) and place it in this scene: ${prompt}. ${NO_TEXT}` : `${prompt}. ${NO_TEXT}`;
    return gemini(input.tenantId, keys.gemini, p, withRef ? ref?.buf ?? null : null, ref?.type ?? "image/jpeg");
  };
  const viaCloudflare = async (prompt: string) => (cf ? { buf: await callCloudflare(cf.accountId, cf.token, "@cf/black-forest-labs/flux-1-schnell", `${prompt}. Photorealistic. ${NO_TEXT}`), type: "image/jpeg" } : null);
  const upload = async (img: { buf: Buffer; type: string } | null, alt: string, source: WpImage["source"]): Promise<WpImage | null> => {
    if (!img) return null;
    const up = await pushToWp(input.cred, img.buf, img.type, alt);
    return up ? { ...up, alt, source } : null;
  };

  // Öne çıkan: ürün referanslı Gemini → Cloudflare → ürünün kendi görseli (sitede zaten var, yeniden yüklenmez).
  let featured: WpImage | null = null;
  for (const step of [() => viaGemini(prompts.featured, true).then((r) => upload(r, input.title, "gemini")), () => viaCloudflare(prompts.featured).then((r) => upload(r, input.title, "cloudflare"))]) {
    try { featured = await step(); } catch (e) { notes.push(`Öne çıkan görsel: ${(e as Error).message}`); }
    if (featured) break;
  }
  if (!featured && input.product?.id) featured = { mediaId: input.product.id, url: input.product.src, alt: input.productName, source: "product" };
  if (!featured) notes.push("Öne çıkan görsel eklenemedi (görsel anahtarı yok ve ürün görseli okunamadı).");

  // İçerik görselleri: ücretsiz önce.
  const inline: { heading: string; image: WpImage }[] = [];
  for (let i = 0; i < input.headings.length; i++) {
    const heading = input.headings[i];
    const prompt = prompts.inline[i] ?? prompts.featured;
    const alt = `${heading} — ${input.productName}`.slice(0, 180);
    let img: WpImage | null = null;
    for (const step of [() => viaCloudflare(prompt).then((r) => upload(r, alt, "cloudflare")), () => viaGemini(prompt, false).then((r) => upload(r, alt, "gemini"))]) {
      try { img = await step(); } catch (e) { notes.push(`İçerik görseli: ${(e as Error).message}`); }
      if (img) break;
    }
    if (!img && keys?.pexels) {
      try {
        const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(heading)}&per_page=1&locale=tr-TR`, { headers: { Authorization: keys.pexels }, signal: AbortSignal.timeout(20_000) });
        const src = r.ok ? ((await r.json()) as { photos?: { src?: { large?: string } }[] }).photos?.[0]?.src?.large : undefined;
        if (src) {
          const d = await safeFetch(src, { signal: AbortSignal.timeout(30_000) });
          if (d.ok) img = await upload({ buf: Buffer.from(await d.arrayBuffer()), type: d.headers.get("content-type") || "image/jpeg" }, alt, "pexels");
        }
      } catch { /* stok da yok */ }
    }
    if (img) inline.push({ heading, image: img });
  }
  if (input.headings.length && inline.length < input.headings.length) notes.push(`${input.headings.length - inline.length} içerik görseli eklenemedi.`);
  return { featured, inline, notes };
}

/** Yüklenen görselleri yazıya bağlar (yazı silinince medya temizliği için). */
export async function attachMediaToPost(cred: ChannelCredentials, postId: number, mediaIds: number[]): Promise<void> {
  for (const id of mediaIds) await wpV2Request(cred, `/media/${id}`, { method: "POST", body: JSON.stringify({ post: postId }) }).catch(() => undefined);
}
