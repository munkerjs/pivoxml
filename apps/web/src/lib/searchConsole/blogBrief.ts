// Sıralama Takibi → blog yazısı: ürünün GERÇEK aramalarından yazı sihirbazı ön dolgusu (SAF; istemci de import eder).
// Yazı sihirbazda kullanıcı onayıyla üretilir/yayınlanır — toplu otomatik yazı YOK (Google seri üretim kuralı).
export interface BlogBriefQuery { query: string; impressions: number; position: number | null }
export interface BlogBrief { productName: string; productUrl: string; topic: string; focusKeyword: string; keywords: string[]; questions: string[] }

const QWORDS = new Set(["nasıl", "neden", "nedir", "hangi", "hangisi", "kaç", "nerede", "niçin", "mi", "mı", "mu", "mü", "ne"]);
/** Soru biçimli arama (Türkçe harflerde \b çalışmadığı için kelimelere bölünür). */
const isQuestion = (q: string) => q.includes("?") || q.toLocaleLowerCase("tr").split(/\s+/).some((w) => QWORDS.has(w));
/** Saf sayılar, tek harfler ve sitenin/markanın yalın adı gibi gezinme aramaları konu olmaz. */
const usable = (q: string) => q.trim().length >= 3 && !/^\d+$/.test(q.trim());

export function buildBlogBrief(input: { name: string; path: string; storeUrl: string; queries: BlogBriefQuery[]; siteName?: string }): BlogBrief {
  const site = (input.siteName ?? "").toLocaleLowerCase("tr").trim();
  const qs = input.queries.filter((q) => usable(q.query) && (!site || q.query.toLocaleLowerCase("tr").trim() !== site))
    .sort((a, b) => b.impressions - a.impressions);
  const keywords = [...new Set(qs.map((q) => q.query.trim()))].slice(0, 8);
  const questions = keywords.filter(isQuestion).slice(0, 5);
  const base = input.storeUrl.replace(/\/+$/, "");
  const productUrl = `${base}${encodeURI(input.path === "/" ? "/" : `${input.path}/`)}`;
  const topic = keywords.length
    ? `"${input.name}" ürününü anlatan, şu aramalarla gelen kişinin sorusunu gerçekten cevaplayan yazı: ${keywords.slice(0, 5).join(", ")}. Seçim, kullanım ve uyumluluk bilgisini yalnız ürün bilgisine dayanarak ver.`
    : `"${input.name}" ürünü: kim için uygun, nasıl seçilir ve nasıl kullanılır. Yalnız ürün bilgisine dayanan, satın alma kararına yardımcı rehber yazı.`;
  return { productName: input.name, productUrl, topic, focusKeyword: keywords[0] ?? "", keywords, questions };
}
