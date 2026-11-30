// AI ürün görseli: hazır kalıplar + modeller (saf — istemci de import eder).
// Ürün sadakati: model ürünü SIFIRDAN çizmez; ürünün kendi fotoğrafını düzenler (logo/yazı/barkod korunur).

export type AiRole = "main" | "alt";
export interface AiTemplate { id: string; label: string; hint: string; role: AiRole; scene: string }

/** Ana görsel yalnız saf beyaz zemin (Google/pazaryeri standardı); alternatifler sahne kalıpları. */
export const AI_TEMPLATES: AiTemplate[] = [
  { id: "white", role: "main", label: "Saf beyaz zemin", hint: "Ana görsel — Google/pazaryeri standardı",
    scene: "a pure seamless white background (#FFFFFF), soft even studio lighting, a subtle natural contact shadow under the product, no props, product centered and fully visible — a clean e-commerce main image" },
  { id: "pedestal", role: "alt", label: "Stüdyo kaidesi", hint: "Kaide üstünde, pastel fon",
    scene: "standing on a minimal white cylindrical pedestal in a studio with a soft pastel backdrop, gentle directional light and soft shadows, premium minimal look" },
  { id: "color", role: "alt", label: "Renkli fon", hint: "Düz renkli stüdyo fonu",
    scene: "on a solid seamless studio backdrop in a soft color that complements the product, dramatic yet soft lighting, clean modern composition" },
  { id: "lifestyle", role: "alt", label: "Yaşam alanı", hint: "Kullanıldığı ortamda",
    scene: "in a realistic, tastefully styled everyday environment where it is naturally used, natural daylight, shallow depth of field" },
  { id: "desk", role: "alt", label: "Masa üstü / ofis", hint: "Modern çalışma masası",
    scene: "on a clean modern office desk with a few subtle related items, natural window light, tidy professional mood" },
  { id: "hand", role: "alt", label: "Elde tutma", hint: "İnsan eli ürünü tutuyor",
    scene: "held naturally in a human hand, close-up, neutral blurred background, realistic skin tones" },
  { id: "flatlay", role: "alt", label: "Üstten (flat lay)", hint: "Yukarıdan düzenli yerleşim",
    scene: "top-down flat lay on a softly textured surface with a few complementary items arranged neatly around it" },
  { id: "nature", role: "alt", label: "Doğal ışık / dış mekân", hint: "Taş/ahşap yüzey, gün ışığı",
    scene: "outdoors on a natural stone or wood surface, soft sunlight, subtle botanical elements in the background" },
  { id: "seasonal", role: "alt", label: "Mevsimsel / kampanya", hint: "Sıcak, şenlikli dekor",
    scene: "with subtle festive seasonal decorations around it, warm cozy light, celebratory campaign mood" },
];

export type AiProvider = "fal" | "ideogram" | "cloudflare";
/** textOnly: model ürün fotoğrafını GÖRMEZ, yalnız yazılı tariften çizer (gerçek ürünle birebir aynı olmayabilir). */
export interface AiModel { id: string; label: string; provider: AiProvider; priceUsd: number; note: string; endpoint: string; multiImage: boolean; textOnly?: boolean; free?: boolean }
/** Fiyatlar görsel başı yaklaşık (sağlayıcı fiyat listesine göre değişebilir). */
export const AI_MODELS: AiModel[] = [
  { id: "fal:nano-banana", provider: "fal", endpoint: "fal-ai/nano-banana/edit", label: "Nano Banana (Gemini Flash Image)", priceUsd: 0.039, multiImage: true, note: "Ürünü koruyarak sahne — dengeli, önerilen" },
  { id: "fal:nano-banana-pro", provider: "fal", endpoint: "fal-ai/nano-banana-pro/edit", label: "Nano Banana Pro", priceUsd: 0.15, multiImage: true, note: "En yüksek kalite, daha pahalı" },
  { id: "fal:flux-kontext", provider: "fal", endpoint: "fal-ai/flux-pro/kontext", label: "FLUX.1 Kontext Pro", priceUsd: 0.04, multiImage: false, note: "Hızlı düzenleme (referans görsel kullanmaz)" },
  // Ücretsiz: Cloudflare Workers AI günlük kotası; FLUX.1 [schnell] Apache-2.0 → üretilen görsel ticari kullanılabilir.
  { id: "cf:flux-schnell", provider: "cloudflare", endpoint: "@cf/black-forest-labs/flux-1-schnell", label: "Cloudflare FLUX.1 schnell (ücretsiz)", priceUsd: 0, multiImage: false, textOnly: true, free: true, note: "Ücretsiz (günlük kota) — ürün fotoğrafını görmez, yalnız tariften çizer; baskılı/tasarım ürünlerde uygun" },
  { id: "ideogram:replace-bg", provider: "ideogram", endpoint: "https://api.ideogram.ai/v1/ideogram-v3/replace-background", label: "Ideogram — arka plan değiştir", priceUsd: 0.06, multiImage: true, note: "Ürüne dokunmaz, yalnız arka planı değiştirir" },
];
export const DEFAULT_AI_MODEL = "fal:nano-banana";

/** Çoklu üretim: birbiriyle ilişkili set türleri. */
export type AiSetMode = "features" | "usage" | "angles" | "variations";
export const AI_SET_MODES: { id: AiSetMode; label: string; hint: string }[] = [
  { id: "features", label: "Özellik hikâyesi", hint: "Her görsel ürünün farklı bir özelliğini/faydasını anlatır (açıklamadan)" },
  { id: "usage", label: "Kullanım senaryoları", hint: "Her görsel farklı bir kullanım ortamı" },
  { id: "angles", label: "Farklı açılar", hint: "Önden, üç çeyrek, yan, yakın detay, üstten, arkadan (en fazla 6)" },
  { id: "variations", label: "Varyasyon", hint: "Aynı kalıptan farklı yorumlar (seçilen adet kadar)" },
];
export const ANGLE_DIRECTIONS = [
  "shot from the front at eye level",
  "shot from a three-quarter angle showing depth",
  "a close-up detail shot of the most distinctive part of the product",
  "shot from directly above (top-down)",
  "shot from the side (profile view)",
  "shot from behind showing the back side",
];
/** Set üst sınırı (AI ihtiyaca göre daha azını planlar). */
export const MAX_SET = 10;
export const SET_STYLE = "This image is part of a coherent product image set: keep the same color grading, lighting style and background family as the other images in the set.";

const FIDELITY = "Use the FIRST image as the product and keep it IDENTICAL: same shape, proportions, colors, materials, labels, logos, printed text and barcode. Do not redraw, restyle, translate or add any text to the product. No watermark, no extra text, no frames.";

/** Model istemi (İngilizce — modeller daha tutarlı). Ideogram yalnız arka plan tarifini alır. */
export function buildAiPrompt(t: AiTemplate, opts: { userPrompt?: string; hasReference?: boolean; productName?: string; provider: AiProvider; direction?: string; inSet?: boolean; visual?: string; printReference?: boolean }): string {
  const extra = (opts.userPrompt ?? "").trim().slice(0, 600);
  const dir = (opts.direction ?? "").trim().slice(0, 400);
  const visual = (opts.visual ?? "").trim().slice(0, 800);
  if (opts.provider === "cloudflare") {
    // Yalnız metin: nesne tarifi + sahne. Ürün fotoğrafı yok → tarif ne kadar somutsa sonuç o kadar isabetli.
    return [
      `Professional e-commerce product photograph of ${visual || (opts.productName ? `"${opts.productName.slice(0, 120)}"` : "the product")}${opts.printReference ? ", a physical object made by 3D printing with fine, clean layer texture" : ""}, ${t.scene}.`,
      dir ? `Scene focus: ${dir}.` : "",
      opts.inSet ? SET_STYLE : "",
      "Photorealistic, sharp focus, true-to-life colors. No text, no letters, no logos, no watermark, no frame.",
      extra ? `Additional direction: ${extra}` : "",
    ].filter(Boolean).join(" ");
  }
  if (opts.printReference && opts.provider === "fal") {
    // Baskılı ürün: kaynak sitedeki görsel YALNIZ nesnenin biçim referansı — arka plan/yazı/filigran/kişiler kopyalanmaz,
    // sonuç yeni çekilmiş bir ürün fotoğrafıdır.
    return [
      `New professional product photograph of a physical 3D-printed object${opts.productName ? ` ("${opts.productName.slice(0, 120)}")` : ""}: ${t.scene}.`,
      visual ? `The object: ${visual}.` : "",
      dir ? `Scene focus for this image: ${dir}.` : "",
      opts.inSet ? SET_STYLE : "",
      "Use the FIRST image ONLY as a reference for the object's shape and proportions. Do NOT copy its background, lighting, props, people, hands, printer, text overlays, watermarks or logos. Render the object as a freshly photographed real item with clean, fine 3D-print layer texture. No text, no watermark, no frame.",
      extra ? `Additional direction from the merchant: ${extra}` : "",
    ].filter(Boolean).join(" ");
  }
  if (opts.provider === "ideogram") return [`Background: ${t.scene}.`, dir && `Scene focus: ${dir}.`, opts.inSet ? SET_STYLE : "", extra && `Additional direction: ${extra}`].filter(Boolean).join(" ");
  return [
    `Professional product photograph of ${opts.productName ? `"${opts.productName.slice(0, 120)}"` : "the product"}: place the exact product ${t.scene}.`,
    dir ? `Scene focus for this image: ${dir}.` : "",
    opts.inSet ? SET_STYLE : "",
    FIDELITY,
    opts.hasReference ? "Use the SECOND image only as a style/scene/lighting reference — never copy its product." : "",
    extra ? `Additional direction from the merchant: ${extra}` : "",
  ].filter(Boolean).join(" ");
}

const RATIOS: [string, number][] = [["1:1", 1], ["4:5", 0.8], ["3:4", 0.75], ["2:3", 2 / 3], ["9:16", 0.5625], ["5:4", 1.25], ["4:3", 4 / 3], ["3:2", 1.5], ["16:9", 16 / 9]];
/** Hedef ölçüye en yakın model en-boy oranı (sonra kesin px'e kodla getirilir). */
export function nearestRatio(width: number, height: number, allowed?: string[]): string {
  const r = width / Math.max(1, height);
  return RATIOS.filter(([k]) => !allowed || allowed.includes(k)).reduce((best, cur) => (Math.abs(cur[1] - r) < Math.abs(best[1] - r) ? cur : best))[0];
}

export type PackKind = "koli" | "paket" | "kutu" | "set";
export interface Packaging { qty: number; kind: PackKind; label: string }
/** Ürün adından (ya da adet artışından) paket bilgisi: "12 Adet", "24'lü Koli", "50 Li", "100 LÜ", "10'lu Paket", "Düzine".
 *  Bulunursa set üretiminde son görsel ürünün müşteriye geleceği paketli/kolili hâlidir. */
export function detectPackaging(name: string, orderIncrement?: number | null): Packaging | null {
  const s = (name ?? "").toLocaleLowerCase("tr-TR");
  // JS \b Türkçe harfleri (ı, ü, ş…) tanımaz → harf sınırı elle.
  const E = "(?![a-zçğıöşü0-9])", B = "(?<![a-zçğıöşü0-9])";
  const has = (w: string) => new RegExp(`${B}${w}${E}`).test(s);
  const any = (...ws: string[]) => ws.some(has);
  const kind: PackKind = any("koli", "kolili", "kolisi") ? "koli" : any("kutu", "kutulu", "kutusu") ? "kutu" : any("set", "seti", "takım", "takımı") ? "set" : "paket";
  let qty = 0;
  // "N'li/N'lü" çok anlamlı: kırtasiyede çoğunlukla paket ("Kalem 5 Li", "Pil 2'li"), ama "2'li Priz", "3'lü grup priz",
  // "4'lü çekmece" bir ÖZELLİK (yuva/göz/bölme sayısı). Kural: varsayılan paket; özellik sözcüğünden hemen önce geliyorsa
  // ya da adda elektrik/mobilya bağlamı varsa (priz, çoklayıcı, dolap…) paket DEĞİL — açık paket sözcüğü yoksa.
  const packWord = any("koli", "kolili", "kolisi", "paket", "paketli", "paketi", "kutu", "kutulu", "kutusu", "set", "seti", "takım", "takımı", "adet");
  const FEATURE = "(?:priz|grup|çoklayıcı|uzatma|göz|gözlü|kademe|kademeli|kat|katlı|bölme|bölmeli|çekmece|çekmeceli|delik|delikli|port|çıkış|kanal|hız|hızlı|yol|yollu|kollu|tekerlek|tekerlekli|ayak|ayaklı|fonksiyon|fonksiyonlu|mod|modlu|anahtar|anahtarlı|sigorta|usb)";
  const featureContext = new RegExp(`${B}(?:priz|çoklayıcı|uzatma|dolap|raf|çekmeceli|adaptör|hub|switch|soket|ocak|ızgara)`).test(s);
  const li = new RegExp(`${B}(\\d{1,4})\\s*['’\`]?\\s*(?:l[ıiuü])${E}(\\s+(?:[a-zçğıöşü0-9.,\\-]+\\s+){0,3}?${FEATURE}${E})?`).exec(s);
  const liOk = !!li && !li[2] && (packWord || !featureContext);
  const m = (liOk ? li : null)
    ?? new RegExp(`${B}(\\d{1,4})\\s*(?:adet|ad\\.|pcs|parça)${E}`).exec(s)
    ?? new RegExp(`${B}(?:koli|paket|kutu)\\s*(?:içi|ici)?\\s*[:x×]?\\s*(\\d{1,4})${E}`).exec(s);
  if (m) qty = Number(m[1]);
  else if (has("düzine")) qty = 12;
  else if ((orderIncrement ?? 1) > 1) qty = Number(orderIncrement);
  if (!(qty >= 2 && qty <= 5000)) return null;
  return { qty, kind, label: `${qty} adet · ${kind}` };
}

/** Paketli/kolili teslim hâli sahne tarifi (setin son görseli). */
export function packagingDirection(p: Packaging): string {
  const n = p.qty;
  if (p.kind === "koli") return `the delivery state: ${n} units of the exact product packed together in a corrugated cardboard shipping carton, carton flaps open so the neatly stacked units inside are visible, showing how the order arrives`;
  if (p.kind === "kutu") return `the delivery state: ${n} units of the exact product packed together in a retail box, lid open showing the units inside neatly arranged`;
  if (p.kind === "set") return `the complete set of ${n} pieces of the exact product arranged together neatly, showing everything included`;
  return `the delivery state: ${n} units of the exact product bundled together as one pack (shrink-wrapped or banded), neatly stacked, showing how the order arrives`;
}
