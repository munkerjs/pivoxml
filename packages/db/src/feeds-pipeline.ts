import { createHash } from "node:crypto";
import { alignNameToBrand, applyNameWordFixes } from "./feeds-name-case";
import { applyMultiValue, applyStripText, applyTransforms, applyTemplate, combineValues, normalizeVatRate, parseCombinedDiscounts, MONEY_TARGET_FIELDS, DISCOUNT_SLOT_FIELDS, COMBINED_DISCOUNT_FIELD, type MultiValueStrategy, type TransformKey, type CombineMode } from "./feeds-transforms";
import { ruleMatches, applyRuleAction, type ActionType } from "./feeds-rules-eval";
import type { MappingRow } from "./feeds-mappings";
import type { RuleWithConditions } from "./feeds-rules";
import type { FeedProductInput } from "./feeds-products";

export interface PField { path: string; value: string }

/** Bir kaynak yolu için değerleri toplar (tam eşleşme; yoksa dizi/iç-içe alt yolları). */
export function getValues(fields: PField[], sourcePath: string): string[] {
  if (!sourcePath) return [];
  // İndeksleri ([n]) atarak karşılaştır: tekrar eden düğüm yolun ORTASINDA olabilir. Örn. çoklu resimde
  // XML `RESIMLER > RESIM(×N) > URL` → flatten `RESIMLER.RESIM[0].URL`, `RESIMLER.RESIM[1].URL` olur;
  // kullanıcı `RESIMLER.RESIM.URL` eşlerse bu norm ile HEPSİ yakalanır (tek resimde de aynı, indekssiz).
  const norm = (p: string) => p.replace(/\[\d+\]/g, "");
  // sourcePath'i DE normalize et: önizleme/ağaç seçici tekrar eden düğümü indeksli yolla verir
  // (`Image.Image[0].ImageUrl`). Eskiden yalnız f.path normalize edildiği için indeksli seçim HİÇ
  // eşleşmiyordu (0 görsel) veya blok seçilince yalnız 1. tekrarı alıyordu. Artık iki taraf da normalize.
  const nsp = norm(sourcePath);
  const matched = fields.filter((f) => norm(f.path) === nsp).map((f) => f.value);
  if (matched.length) return matched;
  // Yol bir ÜST düğümü gösteriyorsa (alt değerleri topla) — normalize edilmiş yolla, geri uyumlu.
  return fields.filter((f) => { const np = norm(f.path); return np.startsWith(`${nsp}[`) || np.startsWith(`${nsp}.`); }).map((f) => f.value);
}

export type MapResult = { product: Record<string, string>; images: string[]; missingField: string | null };

/**
 * Alan eşlemelerini uygular. Zorunlu bir alan boşsa ERKEN ÇIKMAZ: haritalamayı tamamlar ve ilk
 * eksik zorunlu alanı `missingField` olarak bildirir. Böylece matchValue elde kalır ve çağıran,
 * "ürün kayıtlarda varsa fiyat/stoğunu yine de güncelle" kararını verebilir (bkz. evaluateProduct).
 */
export function mapProduct(fields: PField[], mappings: MappingRow[]): MapResult {
  const product: Record<string, string> = {};
  let images: string[] = [];
  let missingField: string | null = null;
  for (const m of mappings) {
    const paths = m.sourcePaths && m.sourcePaths.length ? m.sourcePaths : (m.sourcePath ? [m.sourcePath] : []);
    if (m.targetField === "images") {
      const all = paths.flatMap((p) => getValues(fields, p));
      images = all.length ? all : (m.defaultValue ? [m.defaultValue] : []);
      continue;
    }
    // Her yol kendi içinde (tekrar eden düğümler) multiValueStrategy ile tek değere indirilir;
    // birden çok yol varsa combineMode ile birleştirilir (ör. depo stoklarını topla).
    // Binlik-ayraç sezgisi yalnız PARA/ADET alanlarında (price/stock/extraShipping/discount) uygulanır;
    // ağırlık/en/boy gibi ölçü alanlarında "1.500" ondalık (1.5) kalmalı → money-gate.
    const money = MONEY_TARGET_FIELDS.has(m.targetField);
    const perPath = paths.map((p) => {
      const vals = getValues(fields, p);
      return vals.length ? applyMultiValue(vals, m.multiValueStrategy as MultiValueStrategy, money) : "";
    });
    let v = perPath.length <= 1
      ? (perPath[0] ?? "")
      : combineValues(perPath, (m.combineMode ?? "join") as CombineMode, m.combineSeparator ?? "", money);
    v = applyTransforms(v, (m.transforms ?? []) as TransformKey[], money);
    if (v !== "" && m.stripText) v = applyStripText(v, m.stripText);
    if (v === "" && m.defaultValue != null) v = m.defaultValue;
    // Ek Değer: dolu değere ön/son ek (WordPress prefix/suffix mantığı).
    if (v !== "" && m.affixValue) v = m.affixSide === "left" ? m.affixValue + v : v + m.affixValue;
    if (m.required && v === "" && !missingField) missingField = m.targetField;
    product[m.targetField] = v;
  }
  return { product, images, missingField };
}

/** Filtre kurallarını öncelik sırasıyla uygular (koşullar ham XML alanlarına bakar; aksiyonlar eşlenmiş alanları değiştirir). */
export function applyRules(fields: PField[], mapped: Record<string, string>, rules: RuleWithConditions[]): { product: Record<string, string>; skipped: boolean } {
  let product = { ...mapped };
  const getVal = (path: string) => fields.find((f) => f.path === path)?.value ?? "";
  for (const r of rules) {
    if (!r.isActive) continue;
    if (!ruleMatches(r.conditions, r.conditionLogic, getVal)) continue;
    const res = applyRuleAction(product, r.actionType, r.actionConfig);
    if (res.skip) return { product, skipped: true };
    product = res.product;
  }
  return { product, skipped: false };
}

/** Feed'lerde para birimi serbest metindir; yaygın yazımları enum'daki kanonik koda çevirir. KRİTİK: "TL"/"₺"
 *  → "TRY" — yoksa cur !== "TRY" olur, rate bulunamaz ve priceConverted BOŞ kalır (TL ürünlerinde TL karşılığı
 *  hiç yazılmaz → yayında fiyatlanamaz). Tanınmayan kodlar büyük harfe çevrilip aynen döner. */
export function normalizeCurrency(cur: string): string {
  const c = cur.trim().toUpperCase();
  if (["TRY", "TL", "TRL", "₺", "TÜRK LİRASI", "TURK LIRASI", "TL.", "TRY."].includes(c)) return "TRY";
  if (["USD", "$", "US$", "USD$", "DOLAR", "AMERİKAN DOLARI"].includes(c)) return "USD";
  if (["EUR", "€", "EURO", "AVRO"].includes(c)) return "EUR";
  if (["GBP", "£", "STERLIN", "STERLİN", "İNGİLİZ STERLİNİ"].includes(c)) return "GBP";
  return c;
}

/** Kaynak fiyatını tek kez ayrıştırır. KDV hariç değer sonraki aşamada yeniden sayı-biçimi sezgisine girmez. */
export function parseFeedPrice(raw: string | null | undefined, vat: string | null | undefined, format: NumberFormat = "auto", pricesIncludeVat = false, vatIsNormalized = false): { price: string | null; error?: string } {
  const price = numStrOrNull(raw, { money: true, sep: format });
  if (!pricesIncludeVat) return { price };
  const cleaned = (vat ?? "").replace(/%/g, "").trim().replace(",", ".");
  // DB vat alanı zaten yüzde saklar; ör. 0.5 = %0,5, yeniden %50 yapılmamalı.
  const rate = vatIsNormalized ? cleaned : normalizeVatRate(vat);
  if (!/^\d+(?:\.\d+)?$/.test(cleaned) || rate == null || Number(rate) < 0 || Number(rate) > 100) {
    return { price: null, error: "XML fiyatı KDV dahil ancak KDV oranı eksik/geçersiz. Fiyat güncellenmedi; KDV eşleştirmesini kontrol edin." };
  }
  // feed_products.price numeric(14,4): depolanan hassasiyeti burada sabitle. Böylece çok küçük
  // değerler bilimsel gösterime düşüp sonraki ayrıştırmada büyümez, reparse tekrarları da kararlı kalır.
  return { price: price == null ? null : String(Number((Number(price) / (1 + Number(rate) / 100)).toFixed(4))) };
}

/** Para birimi fallback + dövizli ürünlerde TRY karşılığını (rate ile) yazar. */
/** rates: para birimi → 1 birim için TRY karşılığı (ör. { USD: 32.5, EUR: 35, GBP: 41 }). */
export function applyFinance(product: Record<string, string>, fallbackCurrency: string, rates: Record<string, number>, numberFormat: NumberFormat = "auto", pricesIncludeVat = false): Record<string, string> {
  const p = { ...product };
  // "TL"/"₺" gibi yazımları "TRY"'ye normalize et → yoksa rate bulunamayıp priceConverted boş kalır.
  const cur = normalizeCurrency(p.currency && p.currency.trim() ? p.currency : fallbackCurrency);
  p.currency = cur;
  // numStrOrNull TR/EN karışık formatı doğru çözer ("1.234,56" -> 1234.56). Ham replace(",",".")
  // yalnız İLK virgülü çevirip binlik-ayraçlı fiyatı ~1000 kat küçük okuyordu (priceConverted/fx_rate bozuluyordu).
  // sep: feed-bazlı ondalık ayırıcı (auto/comma/dot) — feed'ler ayracı çelişkili kullandığı için.
  const parsed = parseFeedPrice(p.price, p.vat, numberFormat, pricesIncludeVat);
  const price = Number(parsed.price ?? "0");
  if (pricesIncludeVat) {
    p.priceExVat = parsed.price ?? "";
    if (parsed.error) p.priceError = parsed.error;
  }
  const rate = cur === "TRY" ? 1 : (rates[cur] ?? 0);
  p.priceConverted = cur === "TRY" ? String(price) : (rate ? String(Math.round(price * rate * 100) / 100) : "");
  if (pricesIncludeVat && parsed.price == null) p.priceConverted = "";
  expandCombinedDiscounts(p);
  return p;
}

/** "İskonto (Birleşik)" hedefi ("%5+%9") → boş İskonto 1..5 kademelerine sırayla dağıtır (zincirleme).
 *  Eşleştirme UI'ı ikisinin birlikte seçilmesini engeller; buradaki slot koruması yalnız
 *  bu kural öncesinden kalma (eski) feed'ler için güvenlik ağıdır. */
function expandCombinedDiscounts(p: Record<string, string>): void {
  const parts = parseCombinedDiscounts(p[COMBINED_DISCOUNT_FIELD]);
  if (!parts.length) return;
  let i = 0;
  for (const slot of DISCOUNT_SLOT_FIELDS) {
    if (i >= parts.length) break;
    if ((p[slot] ?? "").trim() !== "") continue; // elle eşlenmiş kademeye dokunma
    p[slot] = parts[i++];
  }
}

/** Ürün alanlarından kararlı sha256 hash (değişiklik tespiti için). */
export function dataHash(product: Record<string, unknown>, images: string[]): string {
  const obj: Record<string, unknown> = { ...product, __images: images };
  const stable = Object.keys(obj).sort().map((k) => `${k}=${JSON.stringify(obj[k])}`).join("|");
  return createHash("sha256").update(stable).digest("hex");
}

export type SkipReason = "mapping_failed" | "skipped_rule" | "skipped_no_value";
export interface ProductSnapshot { name: string | null; sku: string | null; price: string | null; stock: string | null; currency: string | null; stockUnit: string | null; vat: string | null }
export type EvalOutcome =
  | { kind: "ready"; input: FeedProductInput }
  /** Zorunlu alan eksik AMA matchValue var: ürün kayıtlarda VARSA yalnız fiyat/stoğu güncellenir
   *  (yeni ürünse çağıran atlar — eksik veriyle kart açılmaz). Ürün feed'de durduğu için
   *  "görüldü" işaretlenir → yanlışlıkla "Kaldırıldı" sayılmaz. */
  | { kind: "partial"; matchValue: string; ref: string; snapshot: ProductSnapshot; missingField: string; priceError?: string;
      price: string | null; priceConverted: string | null; stock: number | null }
  | { kind: "skip"; reason: SkipReason; ref: string; snapshot: ProductSnapshot; missingField?: string };

const sOrNull = (v?: string) => (v != null && v !== "" ? v : null);

/** Feed-BAZLI sayı biçimi. 'auto' = sezgisel (aşağıdaki heuristik); 'comma' = virgül DAİMA ondalık ayırıcı
 *  (nokta binlik); 'dot' = nokta DAİMA ondalık ayırıcı (virgül binlik). Feed'ler ayracı çelişkili kullandığı
 *  için ("25,555"=25555 vs "556,2480"=556.248) global heuristik ikisine birden çalışmaz; feed başına seçilir. */
export type NumberFormat = "auto" | "comma" | "dot";

/** Numeric kolonlara giden ham metni güvenli ondalık string'e çevirir (yoksa null → PG cast hatası olmaz).
 *  "199,90 TL" → "199.9", "1.234,56" → "1234.56", "1,299.00" → "1299", "N/A" → null.
 *  DB'de numeric ama XML'de çoğu zaman string/biçimli geldiğinden sisteme otomatik anlatır.
 *  opts.sep: feed-bazlı ondalık ayırıcı ('comma'/'dot' → deterministik; boş/'auto' → sezgisel). */
export function numStrOrNull(v?: string | null, opts?: { money?: boolean; sep?: NumberFormat }): string | null {
  if (v == null) return null;
  let s = String(v).trim();
  if (s === "") return null;
  s = s.replace(/[^0-9.,-]/g, ""); // para birimi/harf/boşluk temizle
  if (!/[0-9]/.test(s)) return null;
  const sep = opts?.sep ?? "auto";
  if (sep === "comma") {
    // Virgül = ondalık ayırıcı, nokta = binlik. Son virgülden sonrası kesir; tam kısımdaki TÜM ayraçlar atılır.
    // "556,2480"→556.248, "1.234,56"→1234.56, "25.555"(virgülsüz)→25555.
    const i = s.lastIndexOf(",");
    if (i > -1) s = s.slice(0, i).replace(/[.,]/g, "") + "." + s.slice(i + 1).replace(/[.,]/g, "");
    else s = s.replace(/\./g, "");
  } else if (sep === "dot") {
    // Nokta = ondalık ayırıcı, virgül = binlik. "1,234.56"→1234.56, "25,555"(noktasız)→25555, "12.435"→12.435.
    const i = s.lastIndexOf(".");
    if (i > -1) s = s.slice(0, i).replace(/[.,]/g, "") + "." + s.slice(i + 1).replace(/[.,]/g, "");
    else s = s.replace(/,/g, "");
  } else {
    // auto (sezgisel): son ayraç ondalık, tümü belirsizse PARA heuristiği devreye girer.
    const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
    if (lastComma > -1 && lastDot > -1) {
      // hem virgül hem nokta → sonuncusu ondalık ayırıcı, diğerleri binlik
      if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (lastComma > -1) {
      // yalnız virgül. PARA + son grup 3 hane → binlik ("1,679"→1679); değilse TR ondalık ("199,90"→199.9).
      if (opts?.money && s.slice(lastComma + 1).length === 3) s = s.replace(/,/g, "");
      else s = s.replace(",", ".");
    } else if (lastDot > -1 && opts?.money) {
      // yalnız nokta + PARA: son grup 3 hane VEYA birden çok nokta → BİNLİK ayıracı ("1.679 TRY"→1679,
      // "1.234.567"→1234567). 1-2 hane → ondalık ("199.90"→199.9). NOT: para-dışı (ağırlık "1.500"=1.5 kg)
      // dokunulmaz — o yüzden bu dal yalnız money=true'da çalışır.
      if (s.split(".").length > 2 || s.slice(lastDot + 1).length === 3) s = s.replace(/\./g, "");
    }
  }
  const parts = s.split(".");
  if (parts.length > 2) s = parts.slice(0, -1).join("") + "." + parts[parts.length - 1]; // fazladan nokta = binlik
  const n = parseFloat(s);
  return isFinite(n) ? String(n) : null;
};

/** applyFinance'ın ürettiği priceConverted DAİMA temiz JS-sayı stringidir ("556.248"/"17825.44"): nokta = ondalık.
 *  Ona PARA/binlik heuristiği ("nokta+3hane→binlik") UYGULANMAMALI — yoksa "556.248"→556248 olurdu. Bu yüzden
 *  türev değerler bu ondalık-güvenli yol ile çözülür (heuristik ve sep KAPALI). */
const numFromNormalized = (v?: string | null): string | null => numStrOrNull(v);

/** Örnek fiyat metinlerinden feed'in ondalık ayırıcısını TAHMİN eder (kullanıcı canlı önizlemede onaylar).
 *  Belirsiz kalırsa (tek işaret + tam 3 hane: "25,555") o örnek OY VERMEZ; net örnekler çoğunluğu belirler. */
export function detectNumberFormat(samples: (string | null | undefined)[]): NumberFormat {
  let comma = 0, dot = 0;
  for (const raw of samples) {
    if (raw == null) continue;
    const s = String(raw).replace(/[^0-9.,]/g, "");
    if (!/[0-9]/.test(s)) continue;
    const commas = (s.match(/,/g) ?? []).length;
    const dots = (s.match(/\./g) ?? []).length;
    if (commas === 0 && dots === 0) continue;
    if (commas > 0 && dots > 0) {
      // ikisi de var → sonuncusu ondalık ayırıcı (net sinyal)
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) comma++; else dot++;
    } else if (commas > 0) {
      if (commas > 1) dot++;                                    // "1,234,567" → virgül binlik → nokta ondalık
      else if (s.length - s.lastIndexOf(",") - 1 !== 3) comma++; // "199,9"/"12,4350" → virgül ondalık; 3 hane belirsiz
    } else {
      if (dots > 1) comma++;                                    // "1.234.567" → nokta binlik → virgül ondalık
      else if (s.length - s.lastIndexOf(".") - 1 !== 3) dot++;   // "199.9"/"17825.44" → nokta ondalık; 3 hane belirsiz
    }
  }
  if (comma > dot) return "comma";
  if (dot > comma) return "dot";
  return "auto";
}

const isNumberFormat = (v: unknown): v is NumberFormat => v === "auto" || v === "comma" || v === "dot";

/** Efektif sayı biçimini önceliğe göre çözer: ÜRÜN override > PARA BİRİMİ override > feed varsayılanı.
 *  Karışık-format feed'lerde (aynı feed'de USD nokta, TL virgül) her ürün doğru biçimle ayrıştırılır (0135). */
export function resolveNumberFormat(
  normCurrency: string,
  feedDefault: NumberFormat,
  byCurrency?: Record<string, string> | null,
  productOverride?: string | null,
): NumberFormat {
  if (isNumberFormat(productOverride)) return productOverride;
  const byc = byCurrency?.[normCurrency];
  if (isNumberFormat(byc)) return byc;
  return isNumberFormat(feedDefault) ? feedDefault : "auto";
}

// Tam sayı alanları (stok/min/max) ASLA ondalık olmaz → ayıraç daima binliktir (money:true): "1.500" → 1500.
// sep GEÇİLMEZ: virgül/nokta bu alanlarda her zaman binliktir; feed ondalık seçimi tam-sayıyı bozmamalı ("1,500"→1500).
const iOrNull = (v?: string) => { const s = numStrOrNull(v, { money: true }); return s == null ? null : Math.trunc(parseFloat(s)); };
const snap = (p: Record<string, string>): ProductSnapshot => ({ name: sOrNull(p.name), sku: sOrNull(p.sku), price: sOrNull(p.price), stock: sOrNull(p.stock), currency: sOrNull(p.currency), stockUnit: sOrNull(p.stockUnit), vat: sOrNull(p.vat) });
const EMPTY_SNAP: ProductSnapshot = { name: null, sku: null, price: null, stock: null, currency: null, stockUnit: null, vat: null };

/** Tek ürünü değerlendirir: upsert'e hazır input veya atlama nedeni döner (saf, IO yok). */
export function evaluateProduct(
  fields: PField[],
  mappings: MappingRow[],
  rules: RuleWithConditions[],
  opts: { feedId: string; supplierId: string | null; fallbackCurrency: string; rates: Record<string, number>; pricesIncludeVat?: boolean; numberFormat?: NumberFormat; numberFormatByCurrency?: Record<string, string>; productFormatOverrides?: Record<string, string>; customTemplates?: Record<string, string | null>; nameWordFixes?: Record<string, string> },
): EvalOutcome {
  const mapped = mapProduct(fields, mappings);
  const ruled = applyRules(fields, mapped.product, rules);
  // Ad'daki ı/i hatası: markanın yazımına hizala + kullanıcının onayladığı kelime düzeltmeleri
  // (Ad Yazım Önerileri ekranı). Böylece onaylı düzeltmeyi XML bir sonraki turda geri bozmaz.
  if (ruled.product.name) ruled.product.name = applyNameWordFixes(alignNameToBrand(ruled.product.name, ruled.product.brand), opts.nameWordFixes);
  const ref = (mapped.product.matchValue ?? mapped.product.name ?? "").trim();
  if (ruled.skipped) return { kind: "skip", reason: "skipped_rule", ref, snapshot: snap(mapped.product) };
  // Efektif sayı biçimi: ürün override > para-birimi override > feed varsayılanı (0135). applyFinance de aynı
  // normalizeCurrency'yi uygular (idempotent) → burada yalnız biçim çözümü için normalize ediyoruz.
  const rawCurForFmt = (ruled.product.currency ?? "").trim() ? ruled.product.currency : opts.fallbackCurrency;
  const nf: NumberFormat = resolveNumberFormat(
    normalizeCurrency(rawCurForFmt), opts.numberFormat ?? "auto",
    opts.numberFormatByCurrency, opts.productFormatOverrides?.[(ruled.product.matchValue ?? "").trim()],
  );
  const fin = applyFinance(ruled.product, opts.fallbackCurrency, opts.rates, nf, opts.pricesIncludeVat);
  const netPrice = opts.pricesIncludeVat ? numFromNormalized(fin.priceExVat) : numStrOrNull(fin.price, { money: true, sep: nf });
  const matchValue = (fin.matchValue ?? "").trim();
  if (!matchValue) return { kind: "skip", reason: "skipped_no_value", ref, snapshot: snap(fin) };
  // Zorunlu alan eksik: kart AÇILAMAZ ama mevcut kart ÖLDÜRÜLMEZ → fiyat/stok kısmi güncellenir.
  if (mapped.missingField || fin.priceError) {
    return {
      kind: "partial", matchValue, ref, snapshot: snap(fin), missingField: fin.priceError ? "vat" : mapped.missingField!, ...(fin.priceError ? { priceError: fin.priceError } : {}),
      price: netPrice, priceConverted: numFromNormalized(fin.priceConverted), stock: iOrNull(fin.stock),
    };
  }
  // Değişiklik tespiti (dataHash): priceConverted (kur türevli TRY) DAHİL. Eskiden dışlanıyordu ki
  // "kur oynayınca güncellendi sayılmasın" — ama yan etkisi ağırdı: kur değişse de dataHash aynı
  // kalıp setWhere UPDATE'i tamamen atlıyordu → yeni priceConverted DB'ye HİÇ yazılmıyor, propagate
  // eski oranı okuyup fx_rate'i donduruyor, site fiyatı kuru takip etmiyordu. Kur değişimi TRY satış
  // fiyatını gerçekten değiştirdiği için "güncellendi" sayılması doğrudur.
  const hashSrc = { ...fin };
  // Özel alan hedefleri (custom:<defId>) — mapped.product'tan al, şablon uygula, customValues'a yaz.
  const customValues: Record<string, string> = {};
  for (const k of Object.keys(mapped.product)) {
    if (!k.startsWith("custom:")) continue;
    const raw = String((mapped.product as Record<string, unknown>)[k] ?? "");
    if (raw === "") continue;
    customValues[k.slice(7)] = applyTemplate(opts.customTemplates?.[k.slice(7)], raw);
  }
  for (const hk of Object.keys(hashSrc)) if (hk.startsWith("custom:")) delete (hashSrc as Record<string, unknown>)[hk];
  if (Object.keys(customValues).length) (hashSrc as Record<string, unknown>).customValues = customValues;
  const input: FeedProductInput = {
    feedId: opts.feedId, supplierId: opts.supplierId, matchValue, category: sOrNull(fin.category), gtin: sOrNull(fin.gtin),
    name: sOrNull(fin.name), sku: sOrNull(fin.sku), mpn: sOrNull(fin.mpn), brand: sOrNull(fin.brand),
    description: sOrNull(fin.description), shortDescription: sOrNull(fin.shortDescription),
    sefUrl: sOrNull(fin.sefUrl), metaTitle: sOrNull(fin.metaTitle), metaDescription: sOrNull(fin.metaDescription),
    price: netPrice, priceConverted: numFromNormalized(fin.priceConverted), priceRaw: sOrNull(fin.price), currency: sOrNull(fin.currency),
    vat: normalizeVatRate(fin.vat), stock: iOrNull(fin.stock), minOrder: iOrNull(fin.minOrder), maxOrder: iOrNull(fin.maxOrder),
    // Fiziksel ölçüler (en/boy/yükseklik/genişlik/ağırlık): sep GEÇMEZ. Bunlar doğası gereği küçük ondalıktır
    // (1,5 kg — 1500 değil); money bayrağı olmadığı için "auto" zaten güvenli ondalık okur ("1.5"→1.5, "1,5"→1.5).
    // Para-sep'i buraya uygulamak, parası nokta-binlik olan bir feed'de 1,5'i 15 yapabilir → dokunma.
    stockUnit: sOrNull(fin.stockUnit), en: numStrOrNull(fin.en), boy: numStrOrNull(fin.boy), yukseklik: numStrOrNull(fin.yukseklik),
    genislik: numStrOrNull(fin.genislik), weight: numStrOrNull(fin.weight), extraShipping: numStrOrNull(fin.extraShipping, { money: true, sep: nf }),
    discount1: numStrOrNull(fin.discount1, { money: true, sep: nf }), discount2: numStrOrNull(fin.discount2, { money: true, sep: nf }), discount3: numStrOrNull(fin.discount3, { money: true, sep: nf }), discount4: numStrOrNull(fin.discount4, { money: true, sep: nf }), discount5: numStrOrNull(fin.discount5, { money: true, sep: nf }),
    images: mapped.images, status: true, customValues: Object.keys(customValues).length ? customValues : undefined, dataHash: dataHash(hashSrc, mapped.images),
  };
  return { kind: "ready", input };
}

// --- Diagnostik (Ürün Teşhis aracı) --------------------------------------
// evaluateProduct ile aynı adımları izler ama her adımın izini (trace) döndürür.
// Ana hattı (sıcak yol) bozmamak için ayrı tutulur.

export interface MapFieldTrace { field: string; value: string; required: boolean; missing: boolean }
export interface RuleTraceEntry {
  id: string; name: string; active: boolean; matched: boolean;
  actionType: ActionType; actionField: string | null; actionValue: string | null;
  skipped: boolean; changed: { field: string; from: string; to: string } | null;
}
export type DiagnoseOutcome = "ready" | "mapping_failed" | "skipped_rule" | "skipped_no_value" | "invalid_vat";
export interface DiagnoseResult {
  mapping: MapFieldTrace[];
  images: string[];
  missingField: string | null;
  rules: RuleTraceEntry[];
  skippedByRule: boolean;
  matchValue: string;
  outcome: DiagnoseOutcome;
  finalProduct: Record<string, string>; // kural + finans sonrası (havuza girecek hâl)
}

/** Eşleştirmeyi tüm alanlar için uygular; ilk boş-zorunlu alanı işaretler (atlamaz). */
function mapProductTrace(fields: PField[], mappings: MappingRow[]): { trace: MapFieldTrace[]; product: Record<string, string>; images: string[]; missingField: string | null } {
  const product: Record<string, string> = {};
  const trace: MapFieldTrace[] = [];
  let images: string[] = [];
  let missingField: string | null = null;
  for (const m of mappings) {
    const paths = m.sourcePaths && m.sourcePaths.length ? m.sourcePaths : (m.sourcePath ? [m.sourcePath] : []);
    if (m.targetField === "images") {
      const all = paths.flatMap((p) => getValues(fields, p));
      images = all.length ? all : (m.defaultValue ? [m.defaultValue] : []);
      continue;
    }
    // Binlik-ayraç sezgisi yalnız PARA/ADET alanlarında (price/stock/extraShipping/discount) uygulanır;
    // ağırlık/en/boy gibi ölçü alanlarında "1.500" ondalık (1.5) kalmalı → money-gate.
    const money = MONEY_TARGET_FIELDS.has(m.targetField);
    const perPath = paths.map((p) => {
      const vals = getValues(fields, p);
      return vals.length ? applyMultiValue(vals, m.multiValueStrategy as MultiValueStrategy, money) : "";
    });
    let v = perPath.length <= 1
      ? (perPath[0] ?? "")
      : combineValues(perPath, (m.combineMode ?? "join") as CombineMode, m.combineSeparator ?? "", money);
    v = applyTransforms(v, (m.transforms ?? []) as TransformKey[], money);
    if (v !== "" && m.stripText) v = applyStripText(v, m.stripText);
    if (v === "" && m.defaultValue != null) v = m.defaultValue;
    if (v !== "" && m.affixValue) v = m.affixSide === "left" ? m.affixValue + v : v + m.affixValue;
    const missing = !!m.required && v === "";
    if (missing && !missingField) missingField = m.targetField;
    trace.push({ field: m.targetField, value: v, required: !!m.required, missing });
    product[m.targetField] = v;
  }
  return { trace, product, images, missingField };
}

/** Tek ürünü değerlendirir ve her adımın izini döndürür (Ürün Teşhis aracı için). */
export function diagnoseProduct(
  fields: PField[],
  mappings: MappingRow[],
  rules: RuleWithConditions[],
  opts: { fallbackCurrency: string; rates: Record<string, number>; numberFormat?: NumberFormat; pricesIncludeVat?: boolean; numberFormatByCurrency?: Record<string, string>; productFormatOverrides?: Record<string, string> },
): DiagnoseResult {
  const mapped = mapProductTrace(fields, mappings);
  const getVal = (path: string) => fields.find((f) => f.path === path)?.value ?? "";

  const rulesTrace: RuleTraceEntry[] = [];
  let product = { ...mapped.product };
  let skippedByRule = false;
  for (const r of rules) {
    const field = r.actionConfig?.field ?? null;
    const value = r.actionConfig?.value ?? null;
    if (!r.isActive) {
      rulesTrace.push({ id: r.id, name: r.name, active: false, matched: false, actionType: r.actionType, actionField: field, actionValue: value, skipped: false, changed: null });
      continue;
    }
    const matched = ruleMatches(r.conditions, r.conditionLogic, getVal);
    if (!matched) {
      rulesTrace.push({ id: r.id, name: r.name, active: true, matched: false, actionType: r.actionType, actionField: field, actionValue: value, skipped: false, changed: null });
      continue;
    }
    const before = { ...product };
    const res = applyRuleAction(product, r.actionType, r.actionConfig);
    const changed = field && before[field] !== res.product[field] ? { field, from: before[field] ?? "", to: res.product[field] ?? "" } : null;
    rulesTrace.push({ id: r.id, name: r.name, active: true, matched: true, actionType: r.actionType, actionField: field, actionValue: value, skipped: res.skip, changed });
    if (res.skip) { skippedByRule = true; break; } // applyRules ile aynı: skip'te durur
    product = res.product;
  }

  // matchValue kurallar sonrası ama finanstan bağımsız — atlanan üründe de bilinsin (arama için).
  const matchValue = (product.matchValue ?? "").trim();
  let outcome: DiagnoseOutcome;
  if (skippedByRule) outcome = "skipped_rule";
  else {
    const nf = resolveNumberFormat(normalizeCurrency(product.currency || opts.fallbackCurrency), opts.numberFormat ?? "auto", opts.numberFormatByCurrency, opts.productFormatOverrides?.[matchValue]);
    product = applyFinance(product, opts.fallbackCurrency, opts.rates, nf, opts.pricesIncludeVat);
    outcome = product.priceError ? "invalid_vat" : (mapped.missingField ? "mapping_failed" : (matchValue ? "ready" : "skipped_no_value"));
  }
  return { mapping: mapped.trace, images: mapped.images, missingField: mapped.missingField, rules: rulesTrace, skippedByRule, matchValue, outcome, finalProduct: product };
}
