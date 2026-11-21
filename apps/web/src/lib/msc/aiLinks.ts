/**
 * AI ürün açıklaması bağlantı temizliği (saf). AI, kendisine verilmeyen adreslere bağlantı uydurabiliyor
 * (2026-11: "www.ornek-site.com/laminasyon-filmleri" gibi). Yalnız izin verilen (kullanıcının seçtiği iç bağlantı)
 * adresler kalır; diğer <a> etiketleri kaldırılır, bağlantı METNİ korunur.
 */
const norm = (u: string) => u.trim().replace(/&amp;/g, "&").replace(/\/+$/, "").toLowerCase();

export function stripUnallowedLinks(html: string, allowed: string[]): { html: string; removed: number } {
  if (!html || !/<a\b/i.test(html)) return { html, removed: 0 };
  const ok = new Set(allowed.map(norm).filter(Boolean));
  let removed = 0;
  const out = html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (whole, attrs: string, text: string) => {
    const m = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(attrs);
    if (m && ok.has(norm(m[2]))) return whole;
    removed++;
    return text;
  });
  // Kapanışı olmayan tekil <a ...> kalıntıları
  const cleaned = out.replace(/<a\b(?![^>]*\bhref\s*=\s*(["'])[^"']*\1)[^>]*>/gi, () => { removed++; return ""; });
  return { html: cleaned, removed };
}
