// Kategori/marka düzenleme penceresi — "AI ile hepsini doldur" planı (SAF; istemci de import eder, bağımlılık yok).
// Hangi alanların dolu olduğu, kullanıcının seçimine göre (hepsinin üzerine yaz / yalnız boşları doldur) hangilerinin
// doldurulacağı, AI'dan hangilerinin isteneceği ve gelen yanıtın alanlara nasıl dağıtılacağı burada.

/** Penceredeki doldurulabilir alanlar. description = terimin (kategori/marka) açıklaması; seo* = SEO meta. */
export type TermFillField = "description" | "seoTitle" | "seoDescription" | "focus" | "ogTitle" | "ogDescription";
/** AI'dan istenen alanlar (OG ayrı üretilmez: meta başlık/açıklamadan kopyalanır — tek alanlı "AI ile Üret" ile aynı). */
export type TermAiField = "description" | "seoTitle" | "seoDescription" | "focus";
export type TermFillMode = "overwrite" | "empty";
export type TermFillValues = Partial<Record<TermFillField, string>>;

export const SEO_FILL_FIELDS: TermFillField[] = ["seoTitle", "seoDescription", "focus", "ogTitle", "ogDescription"];
export const TERM_AI_FIELDS: TermAiField[] = ["description", "seoTitle", "seoDescription", "focus"];

export const TERM_FIELD_LABEL: Record<TermFillField, string> = {
  description: "Açıklama",
  seoTitle: "Meta başlık",
  seoDescription: "Meta açıklama",
  focus: "Odak anahtar kelime",
  ogTitle: "OG başlık",
  ogDescription: "OG açıklama",
};

/** OG alanının kaynağı (OG değeri bu alanın üretilen değeridir). */
const OG_SOURCE: Partial<Record<TermFillField, TermAiField>> = { ogTitle: "seoTitle", ogDescription: "seoDescription" };

/** Boş mu? HTML açıklamada etiket/&nbsp;/boşluk dışında metin yoksa boş sayılır (editör boşken "<p></p>" tutar). */
export function isBlankValue(v: string | null | undefined): boolean {
  return !String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").trim();
}

/** Penceredeki alanlardan dolu olanlar (onay sorusu için). */
export function filledFields(current: TermFillValues, available: TermFillField[]): TermFillField[] {
  return available.filter((f) => !isBlankValue(current[f]));
}

/**
 * Doldurulacak alanlar. overwrite = penceredeki hepsi; empty = yalnız boşlar. OG alanı yalnız kaynağı (meta başlık/açıklama)
 * da dolduruluyorsa doldurulur — aksi halde dolu meta başlığın yanında ondan farklı yeni bir OG başlığı çıkardı
 * (boş OG zaten meta başlığı kullanır).
 */
export function fieldsToFill(current: TermFillValues, available: TermFillField[], mode: TermFillMode): TermFillField[] {
  const base = mode === "overwrite" ? available.slice() : available.filter((f) => isBlankValue(current[f]));
  return base.filter((f) => {
    const src = OG_SOURCE[f];
    return !src || base.includes(src);
  });
}

/** AI'dan istenecek alanlar (OG hariç; sabit sırada). */
export function aiFieldsFor(targets: TermFillField[]): TermAiField[] {
  return TERM_AI_FIELDS.filter((f) => targets.includes(f));
}

/** AI yanıtını hedef alanlara dağıtır: yalnız hedefler ve yalnız boş olmayan üretilmiş değerler (boş yanıt mevcut değeri silmez). */
export function applyTermFill(generated: Partial<Record<TermAiField, string>>, targets: TermFillField[]): TermFillValues {
  const out: TermFillValues = {};
  for (const f of targets) {
    const src = (OG_SOURCE[f] ?? f) as TermAiField;
    const v = generated[src];
    if (typeof v === "string" && !isBlankValue(v)) out[f] = v;
  }
  return out;
}
