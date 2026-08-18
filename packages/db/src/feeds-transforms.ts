export const MULTI_VALUE_STRATEGIES = [
  { key: "direct", label: "Direkt al" },
  { key: "sum", label: "Topla" },
  { key: "first", label: "İlk Değeri Al" },
  { key: "last", label: "Son Değeri Al" },
  { key: "concat", label: "Birleştir" },
  { key: "average", label: "Ortalama Al" },
  { key: "max", label: "En Büyük Değeri Al" },
  { key: "min", label: "En Küçük Değeri Al" },
  { key: "count", label: "Sayısını Al" },
] as const;
export type MultiValueStrategy = (typeof MULTI_VALUE_STRATEGIES)[number]["key"];

export const TRANSFORMS = [
  { key: "trim", label: "Boşlukları Kırp" },
  { key: "collapse_spaces", label: "Fazla Boşlukları Tekle" },
  { key: "strip_html", label: "HTML Etiketlerini Temizle" },
  { key: "uppercase_tr", label: "Büyük Harf (TR)" },
  { key: "lowercase_tr", label: "Küçük Harf (TR)" },
  { key: "capitalize_words_tr", label: "Baş Harfleri Büyüt (TR)" },
  { key: "slugify", label: "SEF URL (SEO uyumlu link)" },
  { key: "comma_to_dot", label: "Virgülü Noktaya Çevir (ondalık)" },
  { key: "dot_to_comma", label: "Noktayı Virgüle Çevir" },
  { key: "strip_currency_symbols", label: "Para Simgelerini Sök" },
  { key: "strip_non_numeric", label: "Sayısal Olmayanı Sök" },
  { key: "to_int", label: "Tam Sayıya Çevir" },
  { key: "to_float", label: "Ondalığa Çevir" },
  { key: "round0", label: "Tam Sayıya Yuvarla" },
  { key: "round2", label: "2 Basamağa Yuvarla" },
  { key: "ceil", label: "Yukarı Yuvarla" },
  { key: "floor", label: "Aşağı Yuvarla" },
  { key: "abs", label: "Mutlak Değer" },
  { key: "default_zero", label: "Boşsa 0 Yap" },
] as const;
export type TransformKey = (typeof TRANSFORMS)[number]["key"];

export const PRODUCT_TARGET_FIELDS = [
  "name", "sku", "matchValue", "mpn", "brand", "description", "shortDescription", "price", "currency",
  "vat", "stock", "minOrder", "maxOrder", "stockUnit", "en", "boy", "yukseklik", "genislik", "weight",
  "extraShipping", "images",
] as const;
export type ProductTargetField = (typeof PRODUCT_TARGET_FIELDS)[number];

/** Hedef alanların müşteri-dostu Türkçe etiketleri (UI'da gösterilir). */
export const PRODUCT_FIELDS = [
  { key: "name", label: "Ürün Adı" },
  { key: "sku", label: "Stok Kodu (SKU)" },
  { key: "matchValue", label: "Eşleştirme Değeri (MatchValue)" },
  { key: "category", label: "Kategori" },
  { key: "gtin", label: "Barkod (GTIN)" },
  { key: "mpn", label: "Üretici Parça No (MPN)" },
  { key: "brand", label: "Marka" },
  { key: "description", label: "Açıklama" },
  { key: "shortDescription", label: "Kısa Açıklama" },
  { key: "images", label: "Görseller" },
  { key: "sefUrl", label: "SEF URL" },
  { key: "metaTitle", label: "Meta Başlık (Meta Title)" },
  { key: "metaDescription", label: "Meta Açıklama (Meta Description)" },
  { key: "price", label: "Fiyat" },
  { key: "currency", label: "Para Birimi" },
  { key: "vat", label: "KDV Oranı" },
  { key: "stock", label: "Stok Adedi" },
  { key: "minOrder", label: "Min. Sipariş Adedi" },
  { key: "maxOrder", label: "Maks. Sipariş Adedi" },
  { key: "stockUnit", label: "Stok Birimi" },
  { key: "en", label: "En" },
  { key: "boy", label: "Boy" },
  { key: "yukseklik", label: "Yükseklik" },
  { key: "genislik", label: "Genişlik" },
  { key: "weight", label: "Ağırlık" },
  { key: "extraShipping", label: "Ek Kargo Ücreti" },
  { key: "discount1", label: "İskonto 1 (%)" },
  { key: "discount2", label: "İskonto 2 (%)" },
  { key: "discount3", label: "İskonto 3 (%)" },
  { key: "discount4", label: "İskonto 4 (%)" },
  { key: "discount5", label: "İskonto 5 (%)" },
  { key: "discountsCombined", label: "İskonto (Birleşik) — ör. %5+%9" },
] as const;

export function productFieldLabel(key: string): string {
  return PRODUCT_FIELDS.find((f) => f.key === key)?.label ?? key;
}

/** İskonto kademeleri ve birleşik iskonto hedef alanı. */
export const DISCOUNT_SLOT_FIELDS: readonly string[] = ["discount1", "discount2", "discount3", "discount4", "discount5"];
export const COMBINED_DISCOUNT_FIELD = "discountsCombined";

/**
 * "İskonto (Birleşik)" ile tek tek "İskonto 1..5" AYNI ANDA eşlenemez — birleşik alan zaten
 * 5 kademeyi doldurur, ikisi birlikte olursa hangi değerin geçerli olduğu belirsizleşir.
 * Verilen hedef alan, hâlihazırda eşlenmiş alanlarla çakışıyorsa true döner.
 */
export function discountTargetConflict(key: string, usedKeys: Iterable<string>): boolean {
  const used = new Set(usedKeys);
  if (key === COMBINED_DISCOUNT_FIELD) return DISCOUNT_SLOT_FIELDS.some((k) => used.has(k));
  if (DISCOUNT_SLOT_FIELDS.includes(key)) return used.has(COMBINED_DISCOUNT_FIELD);
  return false;
}

/**
 * Tedarikçinin tek alanda gönderdiği birleşik iskontoyu ("%5+%9") ZİNCİRLEME yüzdelere ayırır → ["5","9"].
 * Ayraçlar: + / ; | ve boşluk. VİRGÜL AYRAÇ DEĞİLDİR — TR'de ondalık ayracıdır ("5,5" = %5,5).
 * % ve boşluklar temizlenir; 0/negatif/geçersiz parçalar atılır; en fazla 5 kademe alınır.
 */
export function parseCombinedDiscounts(raw: string | null | undefined): string[] {
  const s = String(raw ?? "").trim();
  if (!s) return [];
  return s.split(/[+/;|\s]+/)
    .map((p) => p.replace(/%/g, "").replace(",", ".").trim())
    .filter((p) => p !== "" && Number.isFinite(Number(p)) && Number(p) > 0)
    .map((p) => String(Number(p)))
    .slice(0, 5);
}

/** Sistemin sağlıklı çalışması için bir ürünün mutlaka taşıması gereken hedef alanlar. */
export const REQUIRED_PRODUCT_FIELDS: readonly string[] = ["name", "matchValue", "price", "stock", "sefUrl", "stockUnit", "currency", "vat"];

/** Sayısal transformlarda binlik-ayraç sezgisinin (money=true) uygulanacağı PARA/ADET hedef alanları.
 *  numStrOrNull final-parse'ıyla simetrik (feeds-pipeline: price/stock/extraShipping/discount1..5 = money:true).
 *  Ağırlık/en/boy/yükseklik/genişlik burada YOK → "1.500" ondalık (1.5) kalır, 1000× bozulmaz. */
export const MONEY_TARGET_FIELDS: ReadonlySet<string> = new Set([
  "price", "stock", "extraShipping", "discount1", "discount2", "discount3", "discount4", "discount5",
]);

const trUpper = (s: string) => s.replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
const trLower = (s: string) => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
// Sağlam sayısal ayrıştırma (to_int/to_float/round/ceil/floor/abs + multi-value sum/avg/max/min için).
// Eski `parseFloat(v.replace(",","."))` yalnız İLK virgülü çevirir + binlik ayracı bilmez → "12.500,00"'ı
// 12.5'e, to_int ile 12'ye çökertiyordu (1000× fiyat hatası). Burada numStrOrNull'un auto sezgisi yansıtılır
// (feeds-pipeline döngüsel import olmasın diye kopya): son ayraç ondalık, önündekiler binlik.
// money PARAMETRESİ KRİTİK: numStrOrNull binlik-nokta kuralını yalnız money=true iken uygular. TEK ayraç + 3
// haneli grup ("1.500") money'de binlik=1500, PARA-DIŞI'nda (ağırlık/en/boy) ondalık=1.5'tir. money-gate
// olmadan ağırlık "1.500" kg → 1500 kg olup kargo/desi'yi 1000× bozuyordu (regresyon). İKİ ayraçlı ("12.500,00")
// ve ÇOK-ayraçlı ("1.234.567") durumlar zaten kesin binliktir → money'den bağımsız çözülür.
// sep: feed'in sayı biçimi. "comma"/"dot" AÇIKÇA verilmişse binlik-sezgisi DEVRE DIŞI (virgül/nokta hangi
// rolde ise o — ör. comma → virgül DAİMA ondalık; "974,985"→974.985). "auto" (varsayılan) eski sezgiyi korur.
const num = (v: string, money = false, sep: "auto" | "comma" | "dot" = "auto"): number => {
  let s = String(v).replace(/[^0-9.,-]/g, "");
  if (!s || !/[0-9]/.test(s)) return 0;
  if (sep === "comma") {
    const i = s.lastIndexOf(",");
    if (i > -1) s = s.slice(0, i).replace(/[.,]/g, "") + "." + s.slice(i + 1).replace(/[.,]/g, "");
    else s = s.replace(/\./g, "");
  } else if (sep === "dot") {
    const i = s.lastIndexOf(".");
    if (i > -1) s = s.slice(0, i).replace(/[.,]/g, "") + "." + s.slice(i + 1).replace(/[.,]/g, "");
    else s = s.replace(/,/g, "");
  } else {
    const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
    if (lc > -1 && ld > -1) {
      // İki farklı ayraç: son gelen ondalık, diğeri binlik (para/olmayan farketmez — kesin).
      if (lc > ld) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (lc > -1) {
      if (s.split(",").length > 2) s = s.replace(/,/g, "");                              // çok virgül → kesin binlik
      else if (money && s.slice(lc + 1).length === 3) s = s.replace(/,/g, "");           // tek virgül+3hane → yalnız money'de binlik
      else s = s.replace(",", ".");                                                       // aksi halde ondalık
    } else if (ld > -1) {
      if (s.split(".").length > 2) s = s.replace(/\./g, "");                              // çok nokta → kesin binlik
      else if (money && s.slice(ld + 1).length === 3) s = s.replace(/\./g, "");           // tek nokta+3hane → yalnız money'de binlik
      // aksi halde nokta ONDALIK kalır (ağırlık "1.500"=1.5)
    }
  }
  const parts = s.split(".");
  if (parts.length > 2) s = parts.slice(0, -1).join("") + "." + parts[parts.length - 1];
  return parseFloat(s) || 0;
};

// Sayısal transform çıktısını feed'in ondalık stiline geri yazar. KRİTİK (çift-ayrıştırma): to_float 974.985
// (JS-nokta) üretip sonra numStrOrNull VİRGÜL modunda noktayı binlik sanıp yine 974985 yapıyordu. Çıktıyı
// virgül biçiminde ("974,985") verince numStrOrNull(comma) doğru round-trip eder. auto/dot → nokta (String).
const fmt = (n: number, sep: "auto" | "comma" | "dot"): string => (sep === "comma" ? String(n).replace(".", ",") : String(n));

// money: sayısal transformlarda binlik-ayraç sezgisi (yalnız para/adet alanlarında; ağırlık/ölçüde ondalık korunur).
// sep: feed sayı biçimi. Sayısal çıktı `fmt` ile feed stiline geri yazılır → sonraki numStrOrNull(sep) round-trip eder.
export function applyTransform(value: string, key: TransformKey, money = false, sep: "auto" | "comma" | "dot" = "auto"): string {
  switch (key) {
    case "trim": return value.trim();
    case "collapse_spaces": return value.replace(/\s+/g, " ").trim();
    case "strip_html": return value.replace(/<[^>]*>/g, "");
    case "uppercase_tr": return trUpper(value);
    case "lowercase_tr": return trLower(value);
    case "capitalize_words_tr": return value.split(/\s+/).map((w) => w ? trUpper(w[0]) + trLower(w.slice(1)) : w).join(" ");
    case "slugify": return trLower(value).replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    case "comma_to_dot": return value.replace(",", ".");
    case "dot_to_comma": return value.replace(".", ",");
    case "strip_currency_symbols": return value.replace(/[₺$€£]/g, "").trim();
    case "strip_non_numeric": return value.replace(/[^0-9.,-]/g, "");
    case "to_int": return fmt(Math.trunc(num(value, money, sep)), sep);
    case "to_float": return fmt(num(value, money, sep), sep);
    case "round0": return fmt(Math.round(num(value, money, sep)), sep);
    case "round2": return fmt(Math.round(num(value, money, sep) * 100) / 100, sep);
    case "ceil": return fmt(Math.ceil(num(value, money, sep)), sep);
    case "floor": return fmt(Math.floor(num(value, money, sep)), sep);
    case "abs": return fmt(Math.abs(num(value, money, sep)), sep);
    case "default_zero": return value.trim() === "" ? "0" : value;
    default: return value;
  }
}

export function applyTransforms(value: string, keys: TransformKey[], money = false, sep: "auto" | "comma" | "dot" = "auto"): string {
  return keys.reduce((v, k) => applyTransform(v, k, money, sep), value);
}

export function applyMultiValue(values: string[], strategy: MultiValueStrategy, money = false): string {
  const nums = () => values.map((x) => num(x, money));
  switch (strategy) {
    case "direct": case "first": return values[0] ?? "";
    case "last": return values[values.length - 1] ?? "";
    case "concat": return values.join(", ");
    case "count": return String(values.length);
    case "sum": return String(nums().reduce((a, b) => a + b, 0));
    case "average": return values.length ? String(nums().reduce((a, b) => a + b, 0) / values.length) : "0";
    case "max": return values.length ? String(Math.max(...nums())) : "0";
    case "min": return values.length ? String(Math.min(...nums())) : "0";
    default: return values[0] ?? "";
  }
}

/**
 * KDV oranını farklı formatlardan otomatik normalize eder: "%20"→"20", "1"→"1",
 * "20,0"→"20", "0.20"→"20" (0–1 arası ondalık oran yüzdeye çevrilir; 1 ve üzeri
 * olduğu gibi kalır, çünkü %1 KDV geçerlidir). Geçersiz/boşsa null döner.
 */
export function normalizeVatRate(raw?: string | null): string | null {
  if (raw == null) return null;
  const cleaned = String(raw).replace(/%/g, "").trim().replace(",", ".");
  if (cleaned === "") return null;
  const n = parseFloat(cleaned);
  if (!isFinite(n)) return null;
  const pct = n > 0 && n < 1 ? n * 100 : n;
  return String(Math.round(pct * 100) / 100);
}

/** Birden çok XML yolunu tek değere indirme yöntemleri (ör. farklı depo stoklarını topla). */
export const COMBINE_MODES = [
  { key: "join", label: "Ayraçla Birleştir" },
  { key: "sum", label: "Topla" },
  { key: "average", label: "Ortalama Al" },
  { key: "max", label: "En Büyük Değeri Al" },
  { key: "min", label: "En Küçük Değeri Al" },
] as const;
export type CombineMode = (typeof COMBINE_MODES)[number]["key"];

/**
 * Birden fazla kaynak yolundan gelen (her biri tek değere indirgenmiş) değerleri birleştirir.
 * - join: boş olmayanları ayraçla birleştirir (ör. virgül, " - ").
 * - sum/average/max/min: sayısal birleştirme.
 */
export function combineValues(values: string[], mode: CombineMode, separator = "", money = false): string {
  if (mode === "join") return values.filter((v) => v.trim() !== "").join(separator);
  const nums = values.map((x) => num(x, money));
  if (nums.length === 0) return "";
  switch (mode) {
    case "sum": return String(nums.reduce((a, b) => a + b, 0));
    case "average": return String(nums.reduce((a, b) => a + b, 0) / nums.length);
    case "max": return String(Math.max(...nums));
    case "min": return String(Math.min(...nums));
    default: return values[0] ?? "";
  }
}

/**
 * Metin Sil: | ile ayrılmış sabit metinlerin TÜM geçişlerini değerden çıkarır,
 * artakalan çift boşlukları tekler (ör. ürün adındaki "- Ücretsiz Sevk" son eki).
 */
export function applyStripText(value: string, patterns: string | null | undefined): string {
  if (!patterns) return value;
  let v = value;
  for (const p of patterns.split("|")) {
    if (p !== "") v = v.split(p).join("");
  }
  return v.replace(/\s{2,}/g, " ").trim();
}

/** Özel alan şablonu: {deger}/{value} yer tutucularını değerle değiştirir. Şablon boşsa ham değer döner. */
export function applyTemplate(template: string | null | undefined, value: string): string {
  if (!template || !template.trim()) return value;
  return template.replaceAll("{deger}", value).replaceAll("{value}", value);
}
