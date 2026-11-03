// Kategori/marka "AI ile hepsini doldur" — TEK AI isteğinin istemi + yanıt doğrulaması (SAF, sunucu tarafı).
// Google Merchant "yanlış beyan" kuralları (kök CLAUDE.md): uydurma iddia yok (en ucuz, orijinal, garanti, 7/24, aynı gün
// kargo, koşulsuz iade, resmi/yetkili satıcı, indirim oranı, müşteri sayısı…), muadil üründe OEM markasıyla başlayan başlık
// ve "orijinal" yok. İstem bunları yasaklar; yanıt yine de kuralla temizlenir (stripClaims + fixCompatibleTitle).
import DOMPurify from "isomorphic-dompurify";
import { stripClaims } from "../storefront/merchantFacts";
import { fixCompatibleTitle, isCompatibleProductText } from "../merchantPolicy";
import type { TermAiField } from "./termFillPlan";

export type TermFillKind = "category" | "brand";

export interface TermFillRequest {
  kind: TermFillKind;
  name: string;
  /** Kategorinin üst kategorisi (bağlam; opsiyonel). */
  parent?: string;
  fields: TermAiField[];
}

export const SEO_TITLE_MAX = 60;
export const SEO_DESC_MAX = 155;
const FOCUS_MAX = 60;
const DESC_MAX = 4000;
const DESC_TAGS = ["p", "ul", "ol", "li", "strong", "em", "h3", "br"];

/** Muadil (üçüncü taraf) ürün grubu mu? (ad + üst kategori) */
export function isCompatibleTerm(r: Pick<TermFillRequest, "name" | "parent">): boolean {
  return isCompatibleProductText(r.name, r.parent);
}

const FIELD_SPEC: Record<TermAiField, string> = {
  description: `"description": sayfanın açıklaması — 2-3 kısa paragraf, YALNIZ HTML gövde etiketleri (p, ul, li, strong, h3); <html>/<body>, markdown, kod bloğu yok`,
  seoTitle: `"seoTitle": arama sonucunda görünen meta başlık, en çok ${SEO_TITLE_MAX} karakter`,
  seoDescription: `"seoDescription": meta açıklama, en çok ${SEO_DESC_MAX} karakter, tek cümle ya da iki kısa cümle`,
  focus: `"focus": odak anahtar kelime (1-4 kelime, küçük harf, tırnaksız)`,
};

export function buildTermFillPrompt(r: TermFillRequest): { system: string; user: string } {
  const label = r.kind === "category" ? "ürün kategorisi" : "marka";
  const compat = isCompatibleTerm(r);
  const rules = [
    "Google Merchant \"yanlış beyan\" kurallarına uy: doğrulanamayan iddia YAZMA — \"en ucuz\", \"%100\", \"orijinal\", \"garanti\", \"7/24\", \"aynı gün kargo\", \"24/48 saatte teslim\", \"koşulsuz iade\", \"resmi/yetkili satıcı\", indirim oranı, müşteri/ürün sayısı, puan/yorum, sahte aciliyet, sağlık iddiası yok.",
    "Fiyat, kampanya, kargo ve iade vaadi yazma; mağaza adı uydurma.",
    r.kind === "brand" ? "Markayı ve ürün çeşitlerini tanıt; mağazanın bu markanın resmi/yetkili satıcısı olduğunu ima etme." : "Kategorideki ürün türlerini ve kullanım alanlarını anlat.",
    compat ? "Bu bir MUADİL (uyumlu, üçüncü taraf) ürün grubudur: OEM markasıyla (HP, Canon, Brother, Epson…) BAŞLAYAN başlık yazma, \"Muadil\" ya da \"Uyumlu\" ile başla; \"orijinal\" deme, ürünlerin OEM üretimi olduğunu ima etme." : "",
    "Tüm alanlar aynı konuya ve aynı odak kelimeye uyumlu olsun; başlık ve açıklamada tırnak işareti kullanma.",
  ].filter(Boolean);
  const system = `Sen bir e-ticaret SEO içerik yazarısın. Türkçe yazarsın.\n${rules.map((x) => `- ${x}`).join("\n")}\nYALNIZ JSON döndür, başka metin yok. Anahtarlar:\n${r.fields.map((f) => `- ${FIELD_SPEC[f]}`).join("\n")}`;
  const user = `"${r.name.trim()}" adlı ${label}${r.parent?.trim() ? ` (üst kategori: "${r.parent.trim()}")` : ""} sayfası için şu alanları üret: ${r.fields.join(", ")}.`;
  return { system, user };
}

/** Kelime sınırında kısaltır (… eklenmez; meta alanında kesik görünmesin). */
export function clampWords(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.5 ? cut.slice(0, at) : t.slice(0, max)).replace(/[\s,;:–—-]+$/, "").trim();
}

const unquote = (s: string) => s.replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, "").trim();
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Açıklama HTML'i: yalnız izinli etiketler, öznitelik yok; iddialar temizlenir; boş paragraflar atılır. */
export function cleanTermDescription(html: string): string {
  let h = String(DOMPurify.sanitize(html.slice(0, DESC_MAX * 2), { ALLOWED_TAGS: DESC_TAGS, ALLOWED_ATTR: [], KEEP_CONTENT: true }));
  // Düz metin geldiyse paragraflara böl.
  if (!/<(p|ul|ol|h3)\b/i.test(h)) h = h.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${p}</p>`).join("");
  h = stripClaims(h);
  return h.replace(/<(p|li|h3|strong|em)>\s*<\/\1>/g, "").replace(/<(ul|ol)>\s*<\/\1>/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, DESC_MAX);
}

/**
 * AI yanıtını (ayrıştırılmış JSON) doğrular: yalnız istenen alanlar, metin, uzunluk sınırı, Merchant temizliği.
 * Muadil grupta meta başlık OEM markasıyla başlamaz (fixCompatibleTitle). Boş/eksik alan yanıtta yer almaz.
 */
export function normalizeTermFill(raw: unknown, r: TermFillRequest): Partial<Record<TermAiField, string>> {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const compat = isCompatibleTerm(r);
  const out: Partial<Record<TermAiField, string>> = {};
  for (const f of r.fields) {
    const v = str(o[f]).trim();
    if (!v) continue;
    let x = "";
    if (f === "description") x = cleanTermDescription(v);
    else if (f === "seoTitle") {
      x = unquote(stripClaims(v.replace(/<[^>]+>/g, " ")));
      if (compat) x = fixCompatibleTitle(x);
      x = clampWords(x, SEO_TITLE_MAX);
    } else if (f === "seoDescription") x = clampWords(unquote(stripClaims(v.replace(/<[^>]+>/g, " "))), SEO_DESC_MAX);
    else if (f === "focus") x = clampWords(unquote(v.replace(/<[^>]+>/g, " ")).replace(/[.,;:!?]+$/g, ""), FOCUS_MAX).toLocaleLowerCase("tr-TR");
    if (x.replace(/<[^>]*>/g, "").trim()) out[f] = x;
  }
  return out;
}
