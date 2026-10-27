import type { ActiveAiConfig } from "@velocity/db";
import { normalizeBlogTitle } from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import {
  DEFAULT_SETTINGS, LENGTH_MAP, styleDirectives, excerptFromHtml,
  type ContentType, type ContentSettings, type OutlineItem, type SeoResult, type GeneratedPost, type GenerateOptions, type TitleSuggestion,
} from "./pure";

// Blog AI üretim çekirdeği — SERVER/worker tarafı (generateText + @velocity/db kullanır).
// Saf yardımcılar/tipler ./pure içinde; istemci oradan import etmeli.
export * from "./pure";

const prodCtx = (name?: string) => (name && name.trim() ? ` Bu içerik "${name.trim()}" ürününü doğal biçimde öne çıkarmalı (aşırıya kaçmadan, kullanım senaryolarıyla).` : "");

/** Konu önerisi: ürün tanıtımında üründen; blogda sitedeki mevcut yazı/ürün bağlamından (tekrarsız). */
export async function generateTopicSuggestion(cfg: ActiveAiConfig, opts: { contentType: ContentType; language: string; productName?: string; existingTitles?: string[]; productNames?: string[] }): Promise<string> {
  // Not: Gemini JSON modunda çalışır → düz metin yerine JSON iste ve parse et (tüm sağlayıcılarda tutarlı).
  const system = `Sen bir içerik stratejistisin. ${opts.language} dilinde, tek bir blog KONUSU önerirsin (başlık değil, kısa konu cümlesi). YALNIZ JSON döndür: {"konu":"..."}. ${NO_QUOTES} Başka metin yok.`;
  let user: string;
  if (opts.contentType === "product" && opts.productName?.trim()) {
    user = `Ürün: "${opts.productName.trim()}". Bu ürünü doğal biçimde tanıtacak, kullanım senaryosu/problem-çözüm açısı olan ilgi çekici tek bir blog konusu öner.`;
  } else {
    const titles = (opts.existingTitles ?? []).slice(0, 30);
    const prods = (opts.productNames ?? []).slice(0, 40);
    user = [
      "Bu web sitesine uygun YENİ bir blog konusu öner.",
      prods.length ? `Sitede satılan ürünler: ${prods.map((p) => `"${p}"`).join(", ")}.` : "",
      titles.length ? `Zaten yayınlanmış yazı başlıkları (bunları TEKRARLAMA, farklı bir açı bul): ${titles.map((t) => `"${t}"`).join(", ")}.` : "",
      "Konu; sitenin nişine ve ürünlerine uygun, mevcut içerikleri tamamlayan, arama hacmi olabilecek bir konu olsun.",
    ].filter(Boolean).join(" ");
  }
  const obj = extractJson<{ konu?: string; topic?: string }>(await generateText(cfg, system, user, 200));
  return String(obj?.konu ?? obj?.topic ?? "").trim();
}

/** Ürün Tanıtım türü: ürüne dair kısa bir anlatı/açı üretir (outline+içerik bunu kullanır). */
export async function generateProductStory(cfg: ActiveAiConfig, productName: string, topic: string, s: ContentSettings): Promise<string> {
  // Gemini JSON modunda çalışır → JSON iste, parse et.
  const system = `Sen bir içerik stratejistisin. ${s.language} dilinde, bir ürünü doğal biçimde tanıtacak blog yazısı için 3-4 cümlelik bir anlatı/açı (hikâye çerçevesi) üretirsin. YALNIZ JSON döndür: {"metin":"..."}. ${NO_QUOTES} Başka metin yok.`;
  const user = `Ürün: "${productName}". Konu/bağlam: "${topic}". Bu ürünü bir problem-çözüm hikâyesiyle tanıtacak kısa bir açı yaz (kullanım senaryosu, kime hitap ettiği).`;
  const obj = extractJson<{ metin?: string; text?: string }>(await generateText(cfg, system, user, 500));
  return String(obj?.metin ?? obj?.text ?? "").trim();
}

const NO_QUOTES = 'ÖNEMLİ: Metin/başlık değerlerinde çift tırnak (") KULLANMA (JSON bozulur); gerekirse tek tırnak (’) kullan.';
const productFocus = (s: ContentSettings, name?: string) =>
  s.contentType === "product" && name?.trim() ? ` Bu bir ÜRÜN TANITIM içeriği: başlıklar/bölümler "${name.trim()}" ürününü merkeze almalı; onun faydası, kullanımı ve çözdüğü problem üzerinden ilerlemeli.` : prodCtx(name);

// Başlık kuralı: "çengel: açıklama" kalıbı (iki nokta) YASAK — doğrudan, tek parça, insansı başlık.
const TITLE_RULE = 'Başlıklarda iki nokta üst üste (:) ile "çengel: açıklama" kalıbını KULLANMA. Doğrudan, akıcı, tek parça, bir insan editörün yazacağı gibi başlıklar yaz.';
const titleObj = (raw: Array<{ baslik?: string; title?: string; puan?: number | string; score?: number | string }> | undefined): TitleSuggestion[] =>
  (raw ?? []).map((x) => ({ title: String(x?.baslik ?? x?.title ?? "").trim().replace(/\s*:\s*/g, " — "), score: Math.max(0, Math.min(100, Math.round(Number(x?.puan ?? x?.score ?? 0)) || 0)) })).filter((x) => x.title).slice(0, 8);

/** Başlık önerileri + puan (0-100). avoid verilirse "bunları tekrarlama" denir. Ürün tanıtımda ürün-odaklı. */
export async function generateTitlesCore(cfg: ActiveAiConfig, topic: string, s: ContentSettings, productName?: string, avoid?: string[], story?: string): Promise<TitleSuggestion[]> {
  const avoidLine = avoid && avoid.length ? `\nŞu başlıkları VE bunlara çok benzeyenleri KULLANMA: ${avoid.slice(0, 40).map((t) => `'${t}'`).join(", ")}.` : "";
  const system = `Sen bir SEO içerik stratejistisin. ${s.language} dilinde, tıklanabilir ama spam olmayan blog başlıkları üretirsin. ${TITLE_RULE} Her başlığa 0-100 arası bir PUAN ver (SEO uyumu + tıklanabilirlik). YALNIZ JSON: {"basliklar":[{"baslik":"...","puan":85}]}. ${NO_QUOTES} Başka metin yok.`;
  const user = `Konu: "${topic}".${productFocus(s, productName)}${story ? ` Açı: ${story}` : ""} SERP ve GEO için öne çıkacak 6 blog başlığı öner ve puanla.${avoidLine}`;
  const obj = extractJson<{ basliklar?: Array<{ baslik?: string; puan?: number | string }> }>(await generateText(cfg, system, user, 500));
  return titleObj(obj?.basliklar);
}

/** Tek istekte: bağlama uygun bir KONU + o konuya puanlı başlıklar (daha az AI çağrısı). */
export async function generateTopicWithTitles(cfg: ActiveAiConfig, opts: { contentType: ContentType; language: string; productName?: string; existingTitles?: string[]; productNames?: string[] }): Promise<{ topic: string; titles: TitleSuggestion[] }> {
  const s = { ...DEFAULT_SETTINGS, contentType: opts.contentType, language: opts.language };
  const avoid = (opts.existingTitles ?? []).slice(0, 30);
  const ctx = opts.contentType === "product" && opts.productName?.trim()
    ? `Ürün: "${opts.productName.trim()}". Bu ürünü tanıtacak, kullanım senaryosu/problem-çözüm açılı bir konu belirle.`
    : [
        "Bu web sitesine uygun YENİ bir blog konusu belirle.",
        (opts.productNames ?? []).length ? `Sitedeki ürünler: ${(opts.productNames ?? []).slice(0, 40).map((p) => `'${p}'`).join(", ")}.` : "",
        avoid.length ? `Yayınlanmış başlıklar (TEKRARLAMA): ${avoid.map((t) => `'${t}'`).join(", ")}.` : "",
      ].filter(Boolean).join(" ");
  const system = `Sen bir SEO içerik stratejistisin. ${opts.language} dilinde çalışırsın. ${productFocus(s, opts.productName)} ${TITLE_RULE} Başlıklara 0-100 puan ver. YALNIZ JSON: {"konu":"...","basliklar":[{"baslik":"...","puan":90}]}. ${NO_QUOTES} Başka metin yok.`;
  const user = `${ctx} Ardından o konuya uygun, SERP+GEO için güçlü 6 başlık üret ve puanla.`;
  const obj = extractJson<{ konu?: string; topic?: string; basliklar?: Array<{ baslik?: string; puan?: number | string }> }>(await generateText(cfg, system, user, 700));
  return { topic: String(obj?.konu ?? obj?.topic ?? "").trim(), titles: titleObj(obj?.basliklar) };
}

/** Bozuk JSON'da outline'ı gevşek regex ile kurtar (kaçırılmamış tırnak/kesik JSON). */
function parseOutlineLoose(raw: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  const re = /"level"\s*:\s*"(h[2-6])"\s*,\s*"heading"\s*:\s*"([^"]*?)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) items.push({ level: m[1].toLowerCase() as OutlineItem["level"], heading: m[2].trim() });
  return items.filter((x) => x.heading);
}

export async function generateOutlineCore(cfg: ActiveAiConfig, topic: string, title: string, s: ContentSettings, productName?: string, story?: string): Promise<OutlineItem[]> {
  const len = LENGTH_MAP[s.lengthKey];
  const levels = s.useH3 ? "h2/h3/h4" : "yalnız h2";
  const system = `Sen bir SEO içerik editörüsün. ${s.language} dilinde hiyerarşik outline üretirsin. Başlıklar DOĞAL, tam bir ifade/soru gibi olmalı; iki nokta üst üste (:) KULLANMA ve "Konu: alt konu" kalıbından KAÇIN (bir insan editörün yazacağı gibi akıcı başlıklar). YALNIZ JSON: {"outline":[{"level":"h2","heading":"..."}]}. level ${levels} olabilir. ${NO_QUOTES} Başka metin yok.`;
  const user = `Konu: "${topic}". Başlık: "${title}".${productFocus(s, productName)}${story ? ` Açı: ${story}` : ""} ${styleDirectives(s)} Yaklaşık ${len.h2} ana bölüm (H2) içeren, problem→çözüm akışlı bir outline üret.`;
  const raw = await generateText(cfg, system, user, 900);
  const ok = ["h2", "h3", "h4", "h5", "h6"];
  let arr: Array<{ level?: string; heading?: string; title?: string }> = [];
  try { arr = extractJson<{ outline?: typeof arr }>(raw)?.outline ?? []; }
  catch { const loose = parseOutlineLoose(raw); if (loose.length) return loose; throw new Error("Outline JSON çözümlenemedi"); }
  const items = arr.map((x) => ({ level: (ok.includes(x?.level ?? "") ? x!.level : "h2") as OutlineItem["level"], heading: String(x?.heading ?? x?.title ?? "").trim() })).filter((x) => x.heading);
  return items.length ? items : parseOutlineLoose(raw);
}

export async function generateContentCore(cfg: ActiveAiConfig, topic: string, title: string, outline: OutlineItem[], s: ContentSettings, opts?: { productName?: string; productUrl?: string; internalLink?: { name: string; url: string }; keyword?: string; story?: string }): Promise<string> {
  const outlineText = outline.map((o) => `${o.level.toUpperCase()}: ${o.heading}`).join("\n");
  const { enrich } = s;
  const parts: string[] = [];
  if (opts?.productName?.trim()) {
    const cta = opts.productUrl?.trim() ? `<a href="${opts.productUrl.trim()}">Ürünü İncele →</a>` : "bir 'Ürünü İncele →' bağlantısı (#)";
    parts.push(`İçeriğin SONUNDA "${opts.productName.trim()}" ürününü öne çıkaran bir kart ekle (MUTLAKA <blockquote>, div KULLANMA): <blockquote><p><strong>${opts.productName.trim()}</strong> — kısa öneri.</p><p>${cta}</p></blockquote>`);
  }
  if (opts?.internalLink?.name?.trim() && opts.internalLink.url.trim()) parts.push(`İçeride uygun bir yerde "${opts.internalLink.name.trim()}" ürününe şu bağlantıyla doğal bir iç link ver: <a href="${opts.internalLink.url.trim()}">${opts.internalLink.name.trim()}</a>.`);
  if (enrich.boldKeywords && opts?.keyword?.trim()) parts.push(`Odak anahtar kelimeyi ("${opts.keyword.trim()}") ve önemli terimleri metinde <strong> ile vurgula (abartma).`);
  if (enrich.conclusion) parts.push(`En sonda "Sonuç" başlıklı (h2) özetleyici bir bölüm ekle.`);
  if (enrich.faq) parts.push(`En sonda "Sıkça Sorulan Sorular" başlıklı (h2) 3-5 soruluk bir SSS bölümü ekle (her soru <h3>, cevap <p>).`);
  // SEO: doğal anahtar kelime yoğunluğu; başlıklarda ":" kullanma (insansı).
  parts.push(`SEO: odak kelimeyi ve eş anlamlılarını doğal biçimde serpiştir (aşırı tekrar yok); başlıklarda iki nokta üst üste (:) kullanma.`);
  // GEO: yapay zeka aramaları (üretken arama motorları) için optimizasyon.
  if (s.geo?.enabled) {
    const g = s.geo;
    const geo: string[] = ["GEO (yapay zeka aramaları) için: soruları net biçimde yanıtla, önce kısa doğrudan cevap ver sonra detaylandır."];
    if (g.conversational) geo.push("Doğal, soru-cevap tonunda yaz; kullanıcının sorabileceği soruları başlık/paragraf olarak karşıla.");
    if (g.entityClarity) geo.push("Varlıkları/terimleri açıkça tanımla (ne olduğu, ne işe yaradığı) ki AI motorları bağlamı anlasın.");
    if (g.citeStats) geo.push("Mümkünse somut veri/istatistik/örnek ver ve iddiaları gerekçelendir (uydurma sayı verme).");
    if (g.authorAuthority) geo.push("Uzman ve güven veren (E-E-A-T) bir dil kullan; ancak uydurma deneyim yılı, ödül, sertifika, müşteri sayısı, sağlık/mucize iddiası ya da muadil ürün için 'orijinal' ifadesi YAZMA (Google Merchant yanlış beyan).");
    if (g.targetQuestions?.trim()) geo.push(`Şu soruları içerikte mutlaka doğal biçimde yanıtla: ${g.targetQuestions.split("\n").map((q) => q.trim()).filter(Boolean).map((q) => `'${q}'`).join(", ")}.`);
    parts.push(geo.join(" "));
  }
  const humanize = s.humanize !== false
    ? " ÇOK ÖNEMLİ — İNSAN GİBİ YAZ: cümle uzunluklarını ve ritmi değiştir, doğal geçişler kur, klişe/kalıp AI ifadelerinden ('Bu makalede', 'Sonuç olarak', 'Unutmayın ki' aşırı kullanımı) kaçın, gereksiz liste-doldurma yapma, ara sıra retorik soru/örnek/günlük dil kullan. Metin deneyimli bir insan tarafından yazılmış gibi okunmalı ve AI-içerik dedektörlerinden geçmeli."
    : "";
  const system = `Sen deneyimli bir SEO+GEO içerik yazarısın. ${styleDirectives(s)}${humanize} Çıktı YALNIZ şu HTML gövde etiketleri: h2/h3/h4/h5/h6/p/ul/ol/li/strong/em/a/blockquote. <div>, <span>, inline style, <html>/<head>/<body>, markdown veya kod bloğu KULLANMA.`;
  const user = `Konu: "${topic}". Başlık: "${title}".${prodCtx(opts?.productName)}${opts?.story ? ` Açı: ${opts.story}` : ""} Aşağıdaki outline'ı AYNI sırada ve seviyelerle kullan; her başlık altında doğal, bilgilendirici paragraflar yaz. Problem→çözüm akışı.${parts.length ? "\n- " + parts.join("\n- ") : ""}\n\nOutline:\n${outlineText}`;
  return (await generateText(cfg, system, user, 4000, { json: false })).trim();
}

/** GEO için hedeflenen sorular (başlık+konu+outline'dan). AI cevap motorlarında öne çıkacak sorular. */
export async function generateGeoQuestions(cfg: ActiveAiConfig, opts: { title: string; topic: string; outline: OutlineItem[]; language: string }): Promise<string[]> {
  const outlineText = opts.outline.map((o) => o.heading).filter(Boolean).slice(0, 20).join(" | ");
  const system = `Sen bir GEO (yapay zeka aramaları) uzmanısın. ${opts.language} dilinde, bu içeriğin yanıtlaması gereken, kullanıcıların AI aramalarında soracağı 5-7 gerçekçi soru üretirsin. YALNIZ JSON: {"sorular":["...","..."]}. ${NO_QUOTES} Başka metin yok.`;
  const user = `Başlık: "${opts.title}". Konu: "${opts.topic}".${outlineText ? ` Outline: ${outlineText}.` : ""} Bu içeriğe uygun, arama niyeti taşıyan doğal sorular üret.`;
  const obj = extractJson<{ sorular?: string[]; questions?: string[] }>(await generateText(cfg, system, user, 400));
  return (obj?.sorular ?? obj?.questions ?? []).map(String).map((x) => x.trim()).filter(Boolean).slice(0, 8);
}

export async function generateSeoCore(cfg: ActiveAiConfig, title: string, s: ContentSettings, topic?: string, contentHtml?: string): Promise<SeoResult> {
  const plain = (contentHtml ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
  const system = `Sen bir SEO uzmanısın. ${s.language} dilinde. YALNIZ JSON: {"seoTitle":"...","seoDescription":"...","focusKeyword":"...","keywords":["...","..."]}. seoTitle ≤60, seoDescription ≤155 karakter; keywords 4-6 aday anahtar kelime. ${NO_QUOTES} Başka metin yok.`;
  const user = `Başlık: "${title}".${topic ? ` Konu: "${topic}".` : ""}${plain ? `\nÖzet: ${plain}` : ""} SERP+GEO için optimize SEO başlığı, meta açıklaması, odak kelime ve aday anahtar kelimeler üret.`;
  const obj = extractJson<Partial<SeoResult>>(await generateText(cfg, system, user, 500));
  const kws = (obj?.keywords ?? []).map(String).map((x) => x.trim()).filter(Boolean);
  const focus = String(obj?.focusKeyword ?? kws[0] ?? "").trim();
  return { seoTitle: String(obj?.seoTitle ?? "").trim(), seoDescription: String(obj?.seoDescription ?? "").trim(), focusKeyword: focus, keywords: kws.length ? kws : (focus ? [focus] : []) };
}

/** Tam otomatik: (hikâye)→başlık→outline→içerik→(seo). avoidTitles ile dedup. Worker + planlar için. */
export async function generateOnePost(cfg: ActiveAiConfig, opts: GenerateOptions): Promise<GeneratedPost> {
  const s = opts.settings ?? DEFAULT_SETTINGS;
  const avoid = opts.avoidTitles ?? [];
  const avoidNorm = new Set(avoid.map(normalizeBlogTitle).filter(Boolean));
  const story = s.contentType === "product" && opts.productName ? await generateProductStory(cfg, opts.productName, opts.topic, s) : undefined;
  let title = opts.title?.trim() || "";
  if (!title) {
    const titles = (await generateTitlesCore(cfg, opts.topic, s, opts.productName, avoid, story)).map((t) => t.title);
    title = titles.find((t) => !avoidNorm.has(normalizeBlogTitle(t))) || titles[0] || opts.topic;
  }
  const duplicate = avoidNorm.has(normalizeBlogTitle(title));
  const outline = opts.outline?.length ? opts.outline : await generateOutlineCore(cfg, opts.topic, title, s, opts.productName, story);
  const seo = opts.withSeo === false ? { seoTitle: "", seoDescription: "", focusKeyword: "", keywords: [] } : await generateSeoCore(cfg, title, s, opts.topic);
  const content = await generateContentCore(cfg, opts.topic, title, outline, s, { productName: opts.productName, productUrl: opts.productUrl, internalLink: opts.internalLink, keyword: seo.focusKeyword, story });
  return { title, content, excerpt: excerptFromHtml(content), outline, seo, duplicate };
}
