// Google Merchant Center uyumluluk kuralları (saf) — ürün adı/içerik denetimi. Kaynak: Merchant "Yanlış beyan" +
// "Muadil veya yenilenmiş üçüncü taraf ürünler" (support.google.com/merchants/answer/6150127, /7558050).
// Muadil ürün başlığı "Muadil/Uyumlu" ya da üçüncü taraf markasıyla BAŞLAR; OEM markası (HP, Canon…) başta olamaz,
// "orijinal" gibi OEM kelimeleri kullanılamaz. İhlal = ürün reddi / hesap askısı.

/** Yazıcı/ofis OEM markaları (muadil başlıkta BAŞTA olamaz). Küçük harf, Türkçe-duyarsız karşılaştırılır. */
export const OEM_BRANDS = [
  "hp", "hewlett packard", "canon", "brother", "samsung", "epson", "xerox", "lexmark", "kyocera", "ricoh", "oki",
  "panasonic", "sharp", "konica minolta", "konica", "minolta", "toshiba", "dell", "pantum", "olivetti", "utax",
  "triumph adler", "develop", "sindoh", "riso", "zebra", "dymo", "fellowes", "gbc", "royal sovereign",
];

/** Muadil (üçüncü taraf) ürünü işaret eden kelimeler. "uyumlu" TEK BAŞINA sayılmaz: orijinal ürün adlarında da
 *  "P1102 Uyumlu", "USB-C uyumlu" geçer → yalnız "Uyumlu Toner/Kartuş…" (ürün türünden önce) muadil işaretidir. */
const COMPATIBLE_RE = /\b(muadil|compatible|yerine\s+geçer|eşdeğer|generic|third[\s-]?party)\b|\buyumlu\s+(toner|kartuş|kartuşu|mürekkep|mürekkebi|drum|şerit|şeridi|ribbon|fotokondüktör|developer|dolum)/iu;
/** OEM ürün izlenimi veren kelimeler — muadil üründe yasak. */
const OEM_WORDS_RE = /\b(orijinal|orjinal|original|genuine|otantik|authentic)\b/iu;

const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/\s+/g, " ").trim();

export interface PolicyIssue { code: "oem_first" | "oem_word"; message: string }

export function isCompatibleProductText(...texts: (string | null | undefined)[]): boolean {
  // NOT: marka bilgisi varsa guardFeedItem/namePolicy OEM markalı ürünü ayrıca "muadil değil" sayar.
  return texts.some((t) => !!t && COMPATIBLE_RE.test(t));
}

/**
 * Muadil ürün adı kontrolü. `compatible` verilmezse addan sezilir ("muadil/uyumlu" geçiyorsa).
 * Dönen her sorun Merchant'ta ürün reddi sebebidir.
 */
export function compatibleTitleIssues(title: string, compatible = isCompatibleProductText(title)): PolicyIssue[] {
  if (!compatible || !title.trim()) return [];
  const out: PolicyIssue[] = [];
  const t = norm(title);
  const oem = OEM_BRANDS.find((b) => t === b || t.startsWith(b + " ") || t.startsWith(b + "-") || t.startsWith(b + "/"));
  if (oem) out.push({ code: "oem_first", message: `Muadil ürün adı OEM markasıyla ("${oem.toUpperCase()}") başlıyor — "Muadil …" ya da üretici markasıyla başlamalı.` });
  if (OEM_WORDS_RE.test(title)) out.push({ code: "oem_word", message: "Muadil ürün adında \"orijinal\" gibi OEM ifadesi var — kaldırılmalı." });
  return out;
}

/** Muadil başlığında "Muadil"den sonra gelen ürün türü kelimeleri (başa birlikte taşınır). */
const TYPE_WORDS = new Set([
  "toner", "dolum", "kiti", "kit", "mürekkep", "mürekkebi", "kartuş", "kartuşu", "kartuşları", "yazar", "kasa", "şeridi", "şerit",
  "kablo", "etiketi", "etiket", "saat", "kartı", "drum", "ünitesi", "fotokondüktör", "atık", "kutusu", "şişe", "şişesi",
  "developer", "fuser", "kafa", "kafası", "baskı", "ribbon", "film", "filmi", "rulo", "kağıt", "kağıdı", "silindir", "chip", "çip",
]);

/**
 * OEM ile başlayan muadil başlığı Merchant'a uygun hale getirir: "HP 85A Muadil Toner Siyah CE285A …" →
 * "Muadil Toner HP 85A Siyah CE285A …". "Muadil/Uyumlu" kelimesi bulunamazsa başa "Muadil" eklenir; "orijinal"
 * gibi OEM kelimeleri silinir. Uygunsa dokunmaz.
 */
export function fixCompatibleTitle(title: string): string {
  if (!compatibleTitleIssues(title, true).length) return title;
  let t = title.replace(/\s*\b(orijinal|orjinal|original|genuine)\b\s*/giu, " ").replace(/\s{2,}/g, " ").trim();
  if (!compatibleTitleIssues(t, true).length) return t;
  const m = /^(.*?)\s+(muadil|uyumlu)\s+(.*)$/iu.exec(t);
  if (!m) return `Muadil ${t}`;
  const [, prefix, kw, after] = m;
  const words = after.split(/\s+/);
  let n = 0;
  while (n < words.length && TYPE_WORDS.has(words[n].toLocaleLowerCase("tr"))) n++;
  const type = words.slice(0, n).join(" ");
  const rest = words.slice(n).join(" ");
  const keyword = kw.charAt(0).toLocaleUpperCase("tr") + kw.slice(1).toLocaleLowerCase("tr");
  t = [keyword, type, prefix, rest].filter(Boolean).join(" ").replace(/\s+([,)])/g, "$1");
  return t;
}

/** Muadil adını düzelt + üretici markasını başa ekle: "HP 85A Muadil Toner" + PRINTPEN → "PRINTPEN Muadil Toner HP 85A". */
export function fixCompatibleTitleWithMaker(title: string, maker?: string | null): string {
  if (!compatibleTitleIssues(title, true).length) return title;
  let t = fixCompatibleTitle(title);
  const b = cleanBrand(maker);
  if (b && !isOemBrand(b) && !norm(t).startsWith(norm(b))) t = `${b} ${t}`;
  return t;
}

/** Marka alanında geçersiz değer: birden çok marka ("HP;CANON"), "Noname", "Markasız"… → boş sayılır. */
export function cleanBrand(b: string | null | undefined): string {
  const v = String(b ?? "").trim();
  if (!v || /[;|]/.test(v) || /^(no\s*-?\s*name|markasız|marka\s*yok|diğer|generic|-+|n\/?a)$/iu.test(v)) return "";
  return v;
}
export function isOemBrand(b: string | null | undefined): boolean {
  const t = norm(String(b ?? ""));
  return !!t && OEM_BRANDS.some((x) => t === x || t.startsWith(x + " ") || t.startsWith(x + ";"));
}

/**
 * Feed ürünü için Merchant koruması: muadil (üçüncü taraf) ürün OEM markasıyla ya da OEM-önekli başlıkla GİTMEZ.
 * siteBrand = sitedeki (Woo) marka, cardBrand = PivoXML kartındaki marka (üretici; ör. PRINTPEN).
 * Sitedeki marka OEM/geçersiz, kart markası üçüncü taraf ise → ürün muadildir: marka = kart markası, başlık üretici
 * markası + "Muadil …" ile başlar. Marka bilinemiyorsa BOŞ döner (yanlış marka yerine marka yok + identifier_exists=no).
 */
export function guardFeedItem(i: { title: string; siteBrand: string; cardBrand: string }): { title: string; brand: string; compatible: boolean } {
  const site = i.siteBrand.trim(), card = cleanBrand(i.cardBrand);
  const siteClean = cleanBrand(site);
  const mismatch = !!card && !isOemBrand(card) && (!siteClean || isOemBrand(site) || norm(site) !== norm(card));
  // Kart markası OEM ise ürün orijinaldir (başlıkta açıkça "muadil" yoksa) → OEM ürününe "Muadil" denmez, marka korunur.
  const oemCard = !!card && isOemBrand(card);
  const compatible = (isCompatibleProductText(i.title) && !(oemCard && !/\bmuadil\b/iu.test(i.title))) || (mismatch && (!siteClean || isOemBrand(site)));
  // Muadil üründe OEM markası YAZILMAZ: üretici bilinmiyorsa marka boş (→ identifier_exists=no).
  const brand = mismatch ? card : compatible && isOemBrand(siteClean) ? "" : siteClean;
  let title = i.title;
  if (compatible && compatibleTitleIssues(title, true).length) {
    title = fixCompatibleTitle(title);
    if (brand && !isOemBrand(brand) && !norm(title).startsWith(norm(brand))) title = `${brand} ${title}`;
  }
  return { title, brand, compatible };
}
