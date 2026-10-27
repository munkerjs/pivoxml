// İçerik içe aktarma (ör. Aksel içerik pilotu çıktısı ya da Dışa Aktar ile alınıp düzenlenen Excel) — saf doğrulama: kayıt
// listesini okur, alanları kırpar, hataları toplar. İstemci (önizleme) ve sunucu (uygulama) aynı kuralı kullanır.
// Boş/eksik alan = DEĞİŞMEZ (kartın mevcut değeri kalır); kayıtta en az bir içerik alanı dolu olmalı.
export interface ContentItem {
  mscId: string; name: string | null; metaTitle: string | null; metaDescription: string | null; metaKeywords: string[];
  shortDescription: string | null; longDescription: string | null;
  compatiblePrinters: string[]; sources: string[]; confidence: "high" | "medium" | "low" | null; notes: string | null;
}
export const CONTENT_LIMITS = { name: 200, metaTitle: 70, metaDescription: 170, keyword: 60, keywords: 12, html: 100000 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : []);

export function parseContentImport(text: string): { items: ContentItem[]; errors: string[] } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { return { items: [], errors: [`JSON okunamadı: ${(e as Error).message}`] }; }
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : null;
  if (!list) return { items: [], errors: ["Dosya bir dizi (ya da { items: [...] }) olmalı."] };
  return parseContentList(list);
}

/** Kayıt listesini doğrula (JSON dosyası ya da Excel/CSV satırlarından üretilen nesneler — lib/contentImport/table.ts). */
export function parseContentList(list: unknown[]): { items: ContentItem[]; errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();
  const items: ContentItem[] = [];
  list.forEach((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const mscId = typeof o.mscId === "string" ? o.mscId.trim() : "";
    if (!UUID.test(mscId)) { errors.push(`${i + 1}. kayıt: mscId (Kart ID) geçersiz.`); return; }
    if (seen.has(mscId)) { errors.push(`${i + 1}. kayıt: aynı ürün iki kez (${mscId}) — ilki kullanıldı.`); return; }
    const conf = o.confidence === "high" || o.confidence === "medium" || o.confidence === "low" ? o.confidence : null;
    const item: ContentItem = {
      mscId, name: str(o.name, CONTENT_LIMITS.name),
      metaTitle: str(o.metaTitle, CONTENT_LIMITS.metaTitle), metaDescription: str(o.metaDescription, CONTENT_LIMITS.metaDescription),
      metaKeywords: arr(o.metaKeywords).map((k) => k.slice(0, CONTENT_LIMITS.keyword)).slice(0, CONTENT_LIMITS.keywords),
      shortDescription: str(o.shortDescription, CONTENT_LIMITS.html), longDescription: str(o.longDescription, CONTENT_LIMITS.html),
      compatiblePrinters: arr(o.compatiblePrinters), sources: arr(o.sources).filter((u) => /^https?:\/\//i.test(u)),
      confidence: conf, notes: str(o.notes, 2000),
    };
    if (!item.name && !item.metaTitle && !item.metaDescription && !item.metaKeywords.length && !item.shortDescription && !item.longDescription) {
      errors.push(`${i + 1}. kayıt: değiştirilecek içerik yok (ad, meta, açıklama boş).`); return;
    }
    seen.add(mscId);
    items.push(item);
  });
  return { items, errors };
}
