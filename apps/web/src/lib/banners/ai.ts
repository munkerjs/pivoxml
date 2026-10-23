// Banner Yönetimi — sunucu tarafı AI: referans banner'lardan tasarım dilini çıkarma (görsel okuyan metin modeli),
// banner metni yazma (hesabın metin rotası — ücretsiz modeller önce) ve fal.ai ile banner üretimi (stil referansları
// + ürün fotoğrafları tek istekte). Sonuç kesin px'e getirilip /uploads/studio altına kaydedilir, galeriye yazılır.
import sharp from "sharp";
import {
  getImageProviderKeysForTenant, getTenantLimit, countAiRequestsThisMonth, logAiUsage, getActiveAiConfigForTenant, insertBanner,
  type BannerRow, type MscRow,
} from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { stripHtml } from "../siteFeeds/xml";
import { loadImageBytes, saveStudioFile } from "../imageStudio/io";
import { safeFetch } from "../safeFetch";
import { billedPrice } from "../ai/imagePricingServer";
import {
  BANNER_MODELS, FEATURE_ICONS, MAX_PRODUCTS, MAX_VARIANTS, bannerRatio, buildBannerPrompt, sanitizeBannerSettings, sanitizeCopy, clampSide, effectiveStyles,
  type BannerCopy, type BannerSettings,
} from "./catalog";

const toJpegB64 = async (b: Buffer, max = 1024) =>
  (await sharp(b).rotate().flatten({ background: "#ffffff" }).resize(max, max, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()).toString("base64");

async function aiConfig(tid: string) {
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) throw new Error("Önce Entegrasyonlar'dan bir AI modeli/anahtarı tanımlayın (ücretsiz modeller de olur).");
  return { ...cfg, tenantId: tid };
}

/** Referans banner'lardan tasarım dili: stil rehberi, palet, tipografi, yerleşim, sahne, metin üslubu, bileşenler. */
export async function extractBannerStyle(tid: string, referenceUrls: string[]): Promise<Partial<BannerSettings>> {
  if (!referenceUrls.length) throw new Error("Önce en az bir referans banner yükleyin.");
  const cfg = await aiConfig(tid);
  const images = await Promise.all(referenceUrls.slice(0, 4).map(async (u) => ({ mimeType: "image/jpeg", base64: await toJpegB64(await loadImageBytes(u)) })));
  const system = `Sen kıdemli bir marka tasarımcısı ve e-ticaret sanat yönetmenisin. Ekteki banner'lar AYNI mağazanın serisidir.
Görevin: bu serinin tasarım dilini, yeni banner'lar birebir aynı tarzda üretilebilsin diye bir tasarım şartnamesine dökmek.
Ürünleri ve kampanya metinlerini DEĞİL, tekrar eden tasarım kurallarını yaz. Somut ol: oranlar (%), hizalama, renk kodları, ağırlıklar.
Yalnız JSON döndür:
{"styleGuide":"(TR) genel tasarım dili, 3-5 cümle: ferahlık, ışık, kalite hissi, kompozisyon",
 "palette":[{"name":"(TR) rol, örn. Başlık koyu","hex":"#RRGGBB"}],
 "typography":"(TR) font karakteri (ör. geometrik kalın sans), başlık/alt başlık/üst etiket boyut-ağırlık ilişkisi, harf aralığı",
 "layout":"(TR) ızgara: metin bloğu nerede ve genişliği (%), ürünler nerede, boşluklar, ikon satırı konumu",
 "sceneStyle":"(TR) sahne/arka plan: mekân, yüzey, ışık yönü ve sıcaklığı, alan derinliği, aksesuarlar",
 "copyTone":"(TR) metin üslubu: üst etiket kaç kelime ve nasıl, başlık yapısı (1. satır kısa güçlü kelime, 2. satır ürün grubu), alt metin uzunluğu, özellik etiketleri; serideki örnek ifadeler",
 "components":{"eyebrow":true,"title":true,"titleAccent":true,"subtitle":true,"features":true,"brandLogo":false,"tagline":false}}
components: serideki banner'larda o öğe varsa true. brandLogo = üstte marka logosu kullanılıyor mu; tagline = altta ince çizgili küçük slogan var mı.`;
  let raw: string;
  try { raw = await generateText(cfg, system, "Ekteki referans banner'ları incele ve tasarım şartnamesini çıkar.", 2200, { feature: "banner_style", json: true, images }); }
  catch (e) { throw new Error(`Tasarım dili çıkarılamadı — görsel okuyabilen bir AI modeli gerekir (Gemini/Claude/GPT-4o). ${(e as Error).message}`.slice(0, 300)); }
  const j = extractJson<Record<string, unknown>>(raw);
  if (!j) throw new Error("AI yanıtı okunamadı — tekrar deneyin.");
  const s = sanitizeBannerSettings(j);
  return { styleGuide: s.styleGuide, palette: s.palette, typography: s.typography, layout: s.layout, sceneStyle: s.sceneStyle, copyTone: s.copyTone, components: s.components };
}

type ProductLite = Pick<MscRow, "id" | "name" | "brand" | "category" | "shortDescription" | "images">;

/** Banner metni: şablonun bileşenleri + metin üslubu + ürünler + kullanıcının mesajı → kısa Türkçe metinler. */
export async function writeBannerCopy(tid: string, template: BannerSettings, products: ProductLite[], brief: string, siteName?: string | null): Promise<BannerCopy> {
  const cfg = await aiConfig(tid);
  // Ayrı-dil modunda metin ortaktır → ilk dilin üslubu (yoksa şablonun).
  const settings = effectiveStyles(template)[0].settings;
  const comp = settings.components;
  const want = [
    comp.eyebrow && `"eyebrow": üst etiket, 2-3 kelime, BÜYÜK HARF (ör. "KESİNTİSİZ PERFORMANS")`,
    comp.title && `"title": başlık 1. satır, 1-2 kelime, güçlü (ör. "Orijinal")`,
    comp.titleAccent && `"titleAccent": başlık 2. satır, 2-4 kelime, ürün grubu/marka vaadi (ör. "Kartuş ve Tonerler")`,
    comp.subtitle && `"subtitle": alt metin, en fazla 2 kısa cümle/satır, toplam ≤ 10 kelime`,
    comp.features && `"features": 3 adet {"label":"1-3 kelime","icon":"${FEATURE_ICONS.join("|")}"}`,
    comp.brandLogo && `"brandName": ürünler tek markaysa marka adı, değilse ""`,
    comp.tagline && `"tagline": kısa slogan, 3-5 kelime`,
  ].filter(Boolean).join("\n- ");
  const system = `Sen bir Türk e-ticaret sitesinin kıdemli reklam metin yazarısın. Ana sayfa banner'ı için KISA, akılda kalan, doğal Türkçe metinler yaz.
Kurallar: fiyat, indirim, yüzde, "en ucuz", garanti/sertifika gibi doğrulanmamış iddialar YOK. Türkçe karakterleri doğru kullan. Emoji yok.
${settings.copyTone ? `Mağazanın metin üslubu:\n${settings.copyTone}\n` : ""}Yalnız JSON döndür; alanlar:
- ${want}`;
  const user = [
    siteName ? `Mağaza: ${siteName}` : "",
    `Ürünler:\n${products.map((p) => `- ${p.name}${p.brand ? ` (marka: ${p.brand})` : ""}${p.category ? ` [${p.category}]` : ""}${p.shortDescription ? ` — ${stripHtml(p.shortDescription).slice(0, 200)}` : ""}`).join("\n")}`,
    brief ? `Banner'ın mesajı / kampanya: ${brief}` : "",
  ].filter(Boolean).join("\n\n");
  const raw = await generateText(cfg, system, user, 900, { feature: "banner_copy", json: true });
  const j = extractJson<Record<string, unknown>>(raw);
  if (!j) throw new Error("AI metni okunamadı — tekrar deneyin.");
  return sanitizeCopy(j);
}

const mimeOf = (b: Buffer) => (b[0] === 0x89 ? "image/png" : b.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "image/jpeg");
const asDataUri = async (b: Buffer, max: number) => {
  const out = await sharp(b).rotate().resize(max, max, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  return `data:${mimeOf(out)};base64,${out.toString("base64")}`;
};

async function falBanner(key: string, endpoint: string, body: Record<string, unknown>): Promise<Buffer> {
  const res = await fetch(`https://fal.run/${endpoint}`, {
    method: "POST", headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(240_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("fal.ai anahtarı geçersiz ya da yetkisiz.");
  if (res.status === 402) throw new Error("fal.ai bakiyesi yetersiz.");
  if (res.status === 422) throw new Error(`fal.ai isteği reddetti: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  if (!res.ok) throw new Error(`fal.ai üretimi başarısız (HTTP ${res.status}).`);
  const j = (await res.json()) as { images?: { url?: string }[] };
  const u = j.images?.[0]?.url ?? "";
  if (u.startsWith("data:")) return Buffer.from(u.slice(u.indexOf(",") + 1), "base64");
  if (!/^https:\/\//.test(u)) throw new Error("fal.ai görsel döndürmedi (güvenlik filtresi olabilir).");
  const r = await safeFetch(u, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error("Üretilen banner indirilemedi.");
  return Buffer.from(await r.arrayBuffer());
}

/** Kesin px: en yakın orandan üretilen görsel ortadan kırpılarak hedefe oturtulur (oran farkı küçük → kayıp az). */
async function toExact(raw: Buffer, w: number, h: number, format: BannerSettings["format"], quality: number): Promise<{ data: Buffer; ext: "webp" | "jpg" | "png" }> {
  const img = sharp(raw, { limitInputPixels: 80_000_000 }).rotate().resize(w, h, { fit: "cover", position: "centre" });
  if (format === "jpg") return { data: await img.flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toBuffer(), ext: "jpg" };
  if (format === "png") return { data: await img.png({ compressionLevel: 9 }).toBuffer(), ext: "png" };
  return { data: await img.webp({ quality, effort: 5 }).toBuffer(), ext: "webp" };
}

export interface GenerateBannersInput {
  templateId: string; settings: BannerSettings; siteName?: string | null;
  products: ProductLite[]; copy: BannerCopy; direction?: string;
  width: number; height: number; modelId?: string; count: number;
  /** Ayrı-dil modunda üretilecek diller (boş = hepsi). Her dil için count adet. */
  styleIds?: string[];
}
export interface GenerateBannersResult { banners: BannerRow[]; errors: string[]; costUsd: number; prompt: string }

export async function generateBanners(tid: string, userId: string | null, input: GenerateBannersInput): Promise<GenerateBannersResult> {
  const template = sanitizeBannerSettings(input.settings);
  const copy = sanitizeCopy(input.copy);
  const model = BANNER_MODELS.find((m) => m.id === (input.modelId || template.modelId)) ?? BANNER_MODELS[0];
  const width = clampSide(input.width, 1920), height = clampSide(input.height, 1080);
  const count = Math.min(MAX_VARIANTS, Math.max(1, Math.round(input.count) || 1));
  const products = input.products.slice(0, MAX_PRODUCTS);
  const all = effectiveStyles(template);
  const styles = input.styleIds?.length ? all.filter((x) => input.styleIds!.includes(x.id)) : all;
  if (!styles.length) throw new Error("Üretilecek tasarım dili seçilmedi.");
  const total = styles.length * count;
  const billed = await billedPrice(model.id, model.priceUsd); // müşteriye gösterilen (yönetim fiyatı)

  const keys = await getImageProviderKeysForTenant(tid);
  if (!keys.fal) throw new Error("fal.ai anahtarı tanımlı değil — Entegrasyonlar > AI Ürün Görselleri.");
  const limit = await getTenantLimit(tid, "maxAiRequestsPerMonth");
  if (limit != null && (await countAiRequestsThisMonth(tid)) + total > limit) throw new Error(`Aylık AI istek kotanız yetmiyor (${limit}).`);

  // Görsel sırası istemle aynı: stil referansları → logo → ürün fotoğrafları (ürün başına ilk görsel). Ürün/logo bir kez hazırlanır.
  const logo = template.components.brandLogo && copy.logoUrl ? await loadImageBytes(copy.logoUrl).then((b) => asDataUri(b, 800)).catch(() => null) : null;
  const prodUris: string[] = [];
  const usedProducts: ProductLite[] = [];
  for (const p of products) {
    const src = (p.images ?? []).find(Boolean);
    if (!src) continue;
    const uri = await loadImageBytes(src).then((b) => asDataUri(b, 1280)).catch(() => null);
    if (uri) { prodUris.push(uri); usedProducts.push(p); }
  }

  const jobs: { style: string; body: Record<string, unknown>; prompt: string }[] = [];
  for (const st of styles) {
    const refUris = (await Promise.all(st.settings.references.map((u) => loadImageBytes(u).then((b) => asDataUri(b, 1280)).catch(() => null)))).filter((x): x is string => !!x);
    const imageUrls = [...refUris, ...(logo ? [logo] : []), ...prodUris].slice(0, model.maxRefs);
    if (!imageUrls.length) throw new Error("Referans banner ya da görselli ürün yok — şablona referans ekleyin veya görseli olan ürün seçin.");
    const prompt = buildBannerPrompt({
      siteName: input.siteName, width, height, settings: st.settings, copy, direction: input.direction?.trim(), modelRatios: model.ratios,
      products: usedProducts.map((p) => ({ name: p.name, brand: p.brand })), refCount: refUris.length, hasLogo: !!logo,
    });
    const body: Record<string, unknown> = {
      prompt, image_urls: imageUrls, num_images: 1, aspect_ratio: bannerRatio(width, height, model.ratios), output_format: "png", sync_mode: true,
      ...(model.hiRes ? { resolution: Math.max(width, height) > 1400 ? "2K" : "1K" } : {}),
    };
    for (let i = 0; i < count; i++) jobs.push({ style: styles.length > 1 || template.styleMode === "separate" ? st.name : "", body, prompt });
  }

  const banners: BannerRow[] = [];
  const errors: string[] = [];
  // Aynı anda en fazla 4 istek (fal.ai hız sınırı + sunucu belleği).
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        const raw = await falBanner(keys.fal!, model.endpoint, job.body);
        await logAiUsage({ tenantId: tid, userId, feature: "banner", provider: "fal", modelId: model.id, inputTokens: 0, outputTokens: 1, inputUsdPer1m: 0, outputUsdPer1m: model.priceUsd * 1_000_000, billedUsd: billed }).catch(() => {});
        const out = await toExact(raw, width, height, template.format, template.quality);
        const url = await saveStudioFile(tid, out.data, out.ext);
        banners.push(await insertBanner(tid, {
          templateId: input.templateId, mscIds: usedProducts.map((p) => p.id), copy: { ...copy, styleName: job.style || undefined } as unknown as Record<string, unknown>,
          direction: input.direction ?? null, prompt: job.prompt, url, width, height, model: model.label, costUsd: billed,
        }));
      } catch (e) {
        await logAiUsage({ tenantId: tid, userId, feature: "banner", status: "error", provider: "fal", modelId: model.id, inputTokens: 0, outputTokens: 0, inputUsdPer1m: 0, outputUsdPer1m: 0 }).catch(() => {});
        errors.push((e as Error).message.slice(0, 200));
      }
    }
  }));
  return { banners, errors: [...new Set(errors)], costUsd: banners.length * billed, prompt: jobs[0]?.prompt ?? "" };
}
