// Blog yazısındaki ürün kartı + içerik görseli yerleşimi — SAF (istemci de import edebilir).
// AI metne düz bir <blockquote> öneri kutusu yazar; bunu ürünün ana görselli, düğmeli kartıyla değiştiririz. Kart satır içi
// stillidir (her temada düzgün görünür); Pivomart ≥0.2.46 `.pm-blog-product` sınıfıyla kendi renklerini uygular.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const stripTags = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export interface ProductCardInput { name: string; url: string; image?: string | null; blurb?: string; button?: string }

export function productCardHtml(p: ProductCardInput): string {
  const url = esc(p.url);
  const name = esc(p.name.trim());
  const blurb = p.blurb?.trim() ? `<p class="pm-blog-product__d" style="margin:0 0 14px;">${esc(p.blurb.trim())}</p>` : "";
  const img = p.image
    ? `<a class="pm-blog-product__img" href="${url}" style="flex:0 0 150px;display:block;"><img src="${esc(p.image)}" alt="${name}" loading="lazy" width="150" height="150" style="width:150px;height:150px;object-fit:contain;background:#fff;border-radius:10px;display:block;margin:0;" /></a>`
    : "";
  return [
    `<div class="pm-blog-product" style="display:flex;flex-wrap:wrap;align-items:center;gap:20px;padding:18px;margin:28px 0;border:1px solid var(--pm-border,#e5e7eb);border-radius:14px;background:var(--pm-surface2,#f8fafc);">`,
    img,
    `<div class="pm-blog-product__b" style="flex:1 1 240px;min-width:0;">`,
    `<p class="pm-blog-product__t" style="margin:0 0 6px;font-weight:700;font-size:1.08em;line-height:1.35;"><a href="${url}" style="color:inherit;text-decoration:none;">${name}</a></p>`,
    blurb,
    `<a class="pm-btn pm-btn--primary pm-blog-product__btn" href="${url}" role="button" style="display:inline-flex;align-items:center;gap:6px;padding:11px 22px;border-radius:10px;background:var(--pm-primary,#1f2937);border:1px solid var(--pm-primary,#1f2937);color:#fff;text-decoration:none;font-weight:600;line-height:1.2;">${esc(p.button?.trim() || "Ürünü İncele")}</a>`,
    `</div></div>`,
  ].join("");
}

/** AI'ın öneri kutusundaki açıklama: ürün adı öneki ve "Ürünü İncele" bağlantısı atılır. */
export function blurbFromQuote(quoteHtml: string, name: string): string {
  let t = decode(stripTags(quoteHtml.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, " ")));
  const n = name.trim();
  if (n && t.toLocaleLowerCase("tr").startsWith(n.toLocaleLowerCase("tr"))) t = t.slice(n.length);
  return t.replace(/^[\s—–:\-.,]+/, "").replace(/Ürünü İncele\s*→?/gi, "").trim().slice(0, 300);
}

const CLOSING = /<h2[^>]*>\s*(Sonuç|Sıkça Sorulan Sorular|SSS)(?=[\s<:]|$)/i;

/**
 * Ürün kartını yerleştirir: ürün adresini (ya da adını) içeren <blockquote> kartla değiştirilir; yoksa "Sonuç"/SSS
 * başlığının önüne, o da yoksa sona eklenir. Kart yalnız BİR kez bulunur.
 */
export function applyProductCard(html: string, p: ProductCardInput): string {
  if (!p.url.trim() || !p.name.trim()) return html;
  const quotes = [...html.matchAll(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi)];
  const hit = quotes.find((m) => m[1].includes(p.url) || m[1].toLocaleLowerCase("tr").includes(p.name.trim().toLocaleLowerCase("tr")) || /Ürünü İncele/i.test(m[1]));
  if (hit) {
    const card = productCardHtml({ ...p, blurb: p.blurb ?? blurbFromQuote(hit[1], p.name) });
    return html.slice(0, hit.index!) + card + html.slice(hit.index! + hit[0].length);
  }
  const card = productCardHtml(p);
  const m = CLOSING.exec(html);
  return m ? html.slice(0, m.index) + card + "\n" + html.slice(m.index) : `${html}\n${card}`;
}

/** İçerik görselleri için yerleşim başlıkları: kapanış (Sonuç/SSS) dışındaki H2'lerden eşit aralıklı `n` tanesi. */
export function imageHeadings(html: string, n: number): string[] {
  const hs = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => decode(stripTags(m[1]))).filter((h) => h && !/^(Sonuç|Sıkça Sorulan Sorular|SSS)(?=[\s:]|$)/i.test(h));
  if (n <= 0 || !hs.length) return [];
  if (hs.length <= n) return hs;
  const step = hs.length / n;
  return Array.from({ length: n }, (_, i) => hs[Math.min(hs.length - 1, Math.floor(i * step + step / 2))]);
}

/** Görseli verilen H2'nin hemen altına <figure> olarak ekler; başlık bulunamazsa içerik değişmez. */
export function insertFigureAfterHeading(html: string, heading: string, img: { url: string; alt: string }): string {
  const re = /<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  for (const m of html.matchAll(re)) {
    if (decode(stripTags(m[1])) !== heading) continue;
    const at = m.index! + m[0].length;
    const fig = `\n<figure class="wp-block-image size-large"><img src="${esc(img.url)}" alt="${esc(img.alt)}" loading="lazy" /></figure>`;
    return html.slice(0, at) + fig + html.slice(at);
  }
  return html;
}
