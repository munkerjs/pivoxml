import DOMPurify from "isomorphic-dompurify";

/**
 * Güvenilmeyen HTML'i (tedarikçi feed açıklamaları, MSC açıklamaları vb.) render öncesi temizler.
 * script/iframe/on* olay işleyicileri + javascript: URL'leri kaldırılır; yalnız güvenli biçim etiketleri kalır.
 * dangerouslySetInnerHTML'e verilen HER güvenilmeyen içerik bundan geçmelidir (Stored XSS koruması).
 */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) return "";
  return DOMPurify.sanitize(dirty, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "button", "iframe", "object", "embed"],
    FORBID_ATTR: ["style"],
  });
}
