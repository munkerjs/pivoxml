// AI Mağaza Kurucu (Pivomart) — kategori / marka açıklamaları + SEO ve sayfa meta bilgileri (SAF: istem + doğrulama).
// Kategori/marka açıklaması WooCommerce terim açıklamasına (tema kategori sayfasının üstünde gösterir), SEO başlık/açıklama
// eklentinin /seo-meta ucuna (Pivomart dahili SEO ya da kurulu SEO eklentisi) yazılır. Merchant riskli ifadeleri uyarılır.
import { textClaims, type ClaimWarning } from "../merchantFacts";
import type { CatalogDigest } from "./digest";

export interface TermContent { ref: string; description: string; seoTitle: string; seoDesc: string; focus: string }
export interface PageMeta { slug: string; seoTitle: string; seoDesc: string }

/** Kategori/marka içerik istemi (en çok 12 terim/çağrı önerilir). */
export function buildTermContentPrompt(kind: "category" | "brand", refs: string[], digest: CatalogDigest, ctx: { niche: string; storeName: string; language?: string }): { system: string; user: string } {
  const lang = ctx.language && ctx.language !== "tr" ? ctx.language : "Türkçe";
  const what = kind === "category" ? "kategori" : "marka";
  const system = `Sen bir e-ticaret SEO metin yazarısın. "${ctx.storeName}" mağazası (${ctx.niche}) için her ${what} sayfasına içerik yaz.
Her öğe için:
- "description": ${what} sayfasının üstünde görünecek ${lang} açıklama; 2-3 kısa paragraf (<p>), 80-160 kelime; ürün yelpazesini, kullanım alanlarını ve seçim ipuçlarını anlat. Başlık etiketi (h1-h6) KULLANMA.
- "seoTitle": en çok 60 karakter, ${what} adı başta; mağaza adını sona " | ${ctx.storeName}" diye ekleyebilirsin.
- "seoDesc": 140-155 karakter, tıklamaya teşvik eden ama abartısız meta açıklama.
- "focus": 1-3 kelimelik odak anahtar kelime.
KURALLAR: "en ucuz", "%100", "orijinal", "garanti", "7/24", "aynı gün kargo", "resmi/yetkili satıcı", uydurma sayı/indirim YOK. Fiyat, kargo süresi ya da stok vaadi YAZMA.${kind === "brand" ? " Markanın kendisi değil, mağazanın o markanın ürünlerini sattığı anlatılır; marka adına konuşma." : ""}
Yalnız JSON döndür: {"items":[{"ref":"…","description":"<p>…</p>","seoTitle":"…","seoDesc":"…","focus":"…"}]}`;
  const lines = refs.map((ref) => {
    if (kind === "category") {
      const c = digest.categories.find((x) => x.ref === ref);
      if (!c) return null;
      const ps = digest.products.filter((p) => p.catRef === ref).slice(0, 6).map((p) => p.name);
      return `${ref} | ${c.path} | ${c.count} ürün | markalar: ${c.brands.join(", ") || "-"} | örnek ürünler: ${ps.join("; ")}`;
    }
    const b = digest.brands.find((x) => x.ref === ref);
    if (!b) return null;
    const cats = b.categories.map((r) => digest.categories.find((c) => c.ref === r)?.name).filter(Boolean);
    const ps = digest.products.filter((p) => p.brand && p.brand.toLocaleLowerCase("tr-TR") === b.name.toLocaleLowerCase("tr-TR")).slice(0, 6).map((p) => p.name);
    return `${ref} | ${b.name} | ${b.count} ürün | kategoriler: ${cats.join(", ") || "-"} | örnek ürünler: ${ps.join("; ")}`;
  }).filter(Boolean);
  return { system, user: lines.join("\n") };
}

function parseJson(raw: string): Record<string, unknown> | null {
  const s = String(raw ?? "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; }
}
const plain = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Açıklama HTML'i: yalnız p/strong/em/ul/ol/li/br; diğer etiketler sökülür. */
export function cleanDescription(s: unknown): string {
  if (typeof s !== "string") return "";
  const t = s.replace(/<(script|style|iframe)[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<\/?(h[1-6])[^>]*>/gi, "")
    .replace(/<(?!\/?(p|strong|em|ul|ol|li|br)\b)[^>]*>/gi, "").replace(/<(p|strong|em|ul|ol|li|br)\s[^>]*>/gi, "<$1>").trim();
  return t.slice(0, 3000);
}

export function parseTermContent(raw: string, refs: string[], handlingDays?: number): { items: TermContent[]; warnings: ClaimWarning[] } {
  const j = parseJson(raw);
  const allow = new Set(refs);
  const warnings: ClaimWarning[] = [];
  const seen = new Set<string>();
  const items: TermContent[] = [];
  for (const it of Array.isArray(j?.items) ? (j!.items as unknown[]) : []) {
    const o = (it ?? {}) as Record<string, unknown>;
    const ref = String(o.ref ?? "");
    if (!allow.has(ref) || seen.has(ref)) continue;
    seen.add(ref);
    const c: TermContent = { ref, description: cleanDescription(o.description), seoTitle: plain(o.seoTitle, 70), seoDesc: plain(o.seoDesc, 170), focus: plain(o.focus, 60) };
    if (!c.description && !c.seoTitle) continue;
    warnings.push(...textClaims(`${ref} açıklaması`, `${c.description.replace(/<[^>]+>/g, " ")} ${c.seoTitle} ${c.seoDesc}`, handlingDays));
    items.push(c);
  }
  return { items, warnings };
}

/** Sayfa meta istemi: ana sayfa ("" slug), liste sayfaları ve kurumsal/yasal sayfalar. */
export function buildPageMetaPrompt(pages: { slug: string; title: string; summary?: string }[], ctx: { niche: string; storeName: string; tagline?: string; language?: string }): { system: string; user: string } {
  const system = `Sen bir e-ticaret SEO uzmanısın. "${ctx.storeName}" (${ctx.niche}${ctx.tagline ? ` — ${ctx.tagline}` : ""}) mağazasının sayfaları için ${ctx.language && ctx.language !== "tr" ? ctx.language : "Türkçe"} meta bilgileri yaz.
Her sayfa: "seoTitle" en çok 60 karakter (ana sayfada mağaza adı + niş; diğerlerinde sayfa adı + " | ${ctx.storeName}"), "seoDesc" 140-155 karakter, sayfanın gerçek içeriğini anlatan.
"en ucuz", "%100", "orijinal", "garanti", "aynı gün kargo", uydurma sayı/indirim YOK. Yasal sayfalarda bilgilendirici, sade ol.
Yalnız JSON döndür: {"pages":[{"slug":"…","seoTitle":"…","seoDesc":"…"}]}`;
  const user = pages.map((p) => `${p.slug || "(ana sayfa)"} | ${p.title}${p.summary ? ` | ${p.summary.slice(0, 200)}` : ""}`).join("\n");
  return { system, user };
}

export function parsePageMeta(raw: string, slugs: string[], handlingDays?: number): { pages: PageMeta[]; warnings: ClaimWarning[] } {
  const j = parseJson(raw);
  const allow = new Set(slugs);
  const warnings: ClaimWarning[] = [];
  const pages: PageMeta[] = [];
  for (const it of Array.isArray(j?.pages) ? (j!.pages as unknown[]) : []) {
    const o = (it ?? {}) as Record<string, unknown>;
    const slug = o.slug === "(ana sayfa)" ? "" : String(o.slug ?? "");
    if (!allow.has(slug) || pages.some((p) => p.slug === slug)) continue;
    const m: PageMeta = { slug, seoTitle: plain(o.seoTitle, 70), seoDesc: plain(o.seoDesc, 170) };
    if (!m.seoTitle && !m.seoDesc) continue;
    warnings.push(...textClaims(`${slug || "Ana sayfa"} meta`, `${m.seoTitle} ${m.seoDesc}`, handlingDays));
    pages.push(m);
  }
  return { pages, warnings };
}
