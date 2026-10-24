// Rekabet Analizi — saf eşleştirme motoru (DB/IO yok; worker ve testler kullanır). Feed ürünü adını Türkçe-duyarlı
// normalize eder, model kodlarını / sayısal nitelikleri / renkleri çıkarır, iki ürün için puan + gerekçe + ret üretir.

/** Türkçe-duyarlı ASCII katlama: İ/ı/ş/ğ/ü/ö/ç → i/i/s/g/u/o/c, küçük harf. */
export function fold(s: string): string {
  return (s ?? "")
    .replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

/** Marka: katlanmış, yalnız harf/rakam ("CASİO" = "Casio" = "casıo"). */
export function brandNorm(b: string | null | undefined): string {
  return fold(b ?? "").replace(/[^a-z0-9]/g, "");
}

// Adet/paket: "12'li", "12 li", "12li", "24 lü", "10'lu", "50 adet", "3 lü"
const PACK_RE = /(\d+)\s*['’`]?\s*(?:li|lu|lı|lü|adet|ad\.?|pcs|pk)\b/g;
// Ölçü/kapasite: sayı + birim (ondalık nokta/virgül)
const UNIT_RE = /(\d+(?:[.,]\d+)?)\s*(mm|cm|mt|metre|m|ml|lt|l|gr|g|kg|mah|w|v|gb|tb|inch|inc|"|yaprak|sayfa|sf|hane)\b/g;
const UNIT_ALIAS: Record<string, string> = { metre: "m", mt: "m", lt: "l", gr: "g", inc: "inch", '"': "inch", sf: "sayfa" };
// Boyut: "17x24", "16,5*22,5", "90 x 120 cm", "20x30x40" → nums.dim ("17x24"). Model kodu DEĞİL (aksi halde aynı ebattaki
// yüzlerce farklı defter/tahta tek "model" grubunda birleşir).
const DIM_RE = /(?<![a-z0-9])(\d+(?:[.,]\d+)?)\s*(?:cm|mm|mt|m)?\s*[x*×]\s*(\d+(?:[.,]\d+)?)(?:\s*(?:cm|mm|mt|m)?\s*[x*×]\s*(\d+(?:[.,]\d+)?))?(?:\s*(?:cm|mm|mt|m)\b)?/g;

const COLORS = ["siyah", "beyaz", "kirmizi", "mavi", "lacivert", "yesil", "sari", "turuncu", "mor", "pembe", "gri", "kahverengi", "bordo",
  "turkuaz", "lila", "eflatun", "fusya", "gumus", "altin", "bej", "krem", "seffaf", "renkli", "cyan", "magenta", "yellow", "black",
  "fume", "antrasit", "haki", "mint", "somon", "vizon", "hardal", "kayisi", "pudra", "lime", "lavanta", "petrol"];
// "renkli" çok renkli setleri anlatır; tek-renk ile çelişki sayılmaz.
const NEUTRAL_COLOR = new Set(["renkli"]);

export interface Terms {
  normName: string;          // karşılaştırma için katlanmış, sadeleşmiş ad
  tokens: string[];          // anlamlı kelimeler (benzersiz)
  /** Kodlar: "f:<tam kod>" (ms20ucbu), "p:<önek>" (ms20uc — aday arama/varyant ayrımı), "a:<üretici no>" (1904446). */
  codes: string[];
  /** Birim → değer ("pack", "mm", "hane"…) + "ints" (çıplak model no'lar, virgüllü) + "dec" (birimsiz ondalık). */
  nums: Record<string, string>;
  colors: string[];
}

const UNIT_TAIL = /^\d+(li|lu|adet|mm|cm|ml|gr|g|kg|lt|l|mt|m|gb|tb|mah|hane|yaprak|sayfa|w|v|mb|mbs|kb|mhz|ghz|hz|dpi|mp|mpx|rpm|wh|k)$/;
const DIM_TOKEN = /^\d+x\d+(x\d+)?$/;
const isCode = (c: string) => c.length >= 4 && /[a-z]/.test(c) && /\d/.test(c) && !UNIT_TAIL.test(c) && !DIM_TOKEN.test(c);

/** Ad + MPN + SKU'dan terimler. Marka adı token'lardan çıkarılır (benzerliği şişirmesin). */
export function extractTerms(name: string, opts: { mpn?: string | null; sku?: string | null; brand?: string | null } = {}): Terms {
  const nums: Record<string, string> = {};
  // Boyutlar önce çıkarılır; adın geri kalanında (birim/kod/ints) tekrar sayılmasın.
  const raw = fold(name).replace(DIM_RE, (_m, a: string, b: string, c?: string) => {
    nums.dim = [a, b, c].filter(Boolean).map((x) => String(Number(x!.replace(",", ".")))).join("x");
    return " ";
  });
  for (const m of raw.matchAll(PACK_RE)) nums.pack = String(Number(m[1]));
  for (const m of raw.matchAll(UNIT_RE)) {
    const unit = UNIT_ALIAS[m[2]] ?? m[2];
    nums[unit] = String(Number(m[1].replace(",", ".")));
  }
  const codes = new Set<string>();
  // Tireli/bitişik kodlar: "ms-20uc-bu" → tam "ms20ucbu" + önekler "ms20uc"; yalnız tire ayraç (boşluk değil).
  const addCode = (seq: string) => {
    const parts = seq.split("-").filter(Boolean);
    const full = parts.join("");
    if (!isCode(full)) return;
    codes.add(`f:${full}`);
    for (let k = 1; k <= parts.length; k++) { const pre = parts.slice(0, k).join(""); if (isCode(pre)) codes.add(`p:${pre}`); }
  };
  const codeSrc = `${raw} ${fold(opts.mpn ?? "").replace(DIM_RE, " ")}`;
  for (const m of codeSrc.matchAll(/\b[a-z0-9]+(?:-[a-z0-9]+)*\b/g)) addCode(m[0]);
  // Üretici/artikel numaraları (5–13 hane, yalnız rakam): iki tedarikçide aynıysa güçlü kanıt, farklıysa farklı ürün.
  for (const m of raw.matchAll(/\b(\d{5,13})\b/g)) codes.add(`a:${m[1].replace(/^0+/, "")}`);
  // Çıplak model no'ları (1–4 hane; birim/adet olmayan) ve birimsiz ondalıklar (0.5 / 0.7 uç kalınlığı vb.).
  const stripped = raw.replace(PACK_RE, " ").replace(UNIT_RE, " ");
  const ints = [...new Set([...stripped.matchAll(/(?:^|[\s(])(\d{1,4})(?=$|[\s),])/g)].map((m) => String(Number(m[1]))))];
  if (ints.length) nums.ints = ints.sort().join(",");
  const dec = [...stripped.matchAll(/(?:^|\s)(\d+[.,]\d+)(?=$|\s)/g)].map((m) => String(Number(m[1].replace(",", "."))));
  if (dec.length) nums.dec = [...new Set(dec)].sort().join(",");
  const brand = brandNorm(opts.brand);
  // Kelimeler: sayı/adet/birim parçaları hariç (onlar nums'ta, çelişki kontrolü orada) → "Pastel Boya 12 Li" ile "24 Lü"
  // ad olarak aynı görünür, adet çelişkisiyle reddedilir.
  const words = stripped.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length >= 2 && t !== brand && !/^\d+$/.test(t) && !["li", "lu", "adet"].includes(t));
  // Renkler ayrıca çelişki kontrolünde; benzerliğe katılmaz (renk farkı benzerliği düşürüp reddi atlatmasın).
  const colors = [...new Set(words.filter((t) => COLORS.includes(t)))];
  const tokens = [...new Set(words.filter((t) => !COLORS.includes(t)))];
  return { normName: tokens.join(" "), tokens, codes: [...codes], nums, colors };
}

const listOf = (v: string | undefined) => (v ? v.split(",") : []);
// Set/çoklu sunum sözcükleri: bir tarafta varsa öbüründe yoksa farklı ürün (tekli ↔ set/stand/koli).
const SET_WORDS = ["set", "seti", "stand", "standi", "paket", "paketi", "kutu", "kutusu", "koli", "kolisi", "takim", "takimi", "display"];
const hasSet = (t: Terms) => t.tokens.some((w) => SET_WORDS.includes(w));
/** Üretici numaraları eşit sayılır: biri diğerinin öneki (≥6 hane; "5020348199" ↔ "5020348199000"). */
const artEq = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 6 && (x.startsWith(y) || y.startsWith(x)));
const arts = (t: Terms) => t.codes.filter((c) => c.startsWith("a:")).map((c) => c.slice(2));
const disjoint = (a: string[], b: string[]) => a.length > 0 && b.length > 0 && !a.some((x) => b.includes(x));

/** Sayısal nitelik / renk / üretici no çelişkisi: varsa gerekçesini döner (ret). */
export function conflictOf(a: Terms, b: Terms): string | null {
  for (const k of Object.keys(a.nums)) {
    if (k === "ints" || k === "dec") continue;
    if (b.nums[k] !== undefined && b.nums[k] !== a.nums[k]) return k === "pack" ? `Adet farklı (${a.nums[k]} / ${b.nums[k]})` : k === "dim" ? `Ebat farklı (${a.nums[k]} / ${b.nums[k]})` : `${k} farklı (${a.nums[k]} / ${b.nums[k]})`;
  }
  if (disjoint(listOf(a.nums.dec), listOf(b.nums.dec))) return `Ölçü farklı (${a.nums.dec} / ${b.nums.dec})`;
  if (disjoint(listOf(a.nums.ints), listOf(b.nums.ints))) return `Model no farklı (${a.nums.ints} / ${b.nums.ints})`;
  const aa = arts(a), ab = arts(b);
  if (aa.length && ab.length && !aa.some((x) => ab.some((y) => artEq(x, y)))) return "Üretici numarası farklı";
  // Bir tarafta 4 haneli ürün kodu, öbüründe 5+ haneli kod var ve hiçbiri öbüründe geçmiyorsa ("Numaratör 15910" ↔ "Numaratör 5830").
  const longInts = (t: Terms) => listOf(t.nums.ints).filter((x) => x.length >= 4);
  const ia = longInts(a), ib = longInts(b);
  if ((ia.length && ab.length && !ia.some((x) => ab.includes(x)) && !ab.some((y) => ia.includes(y))) ||
      (ib.length && aa.length && !ib.some((x) => aa.includes(x)) && !aa.some((y) => ib.includes(y)))) return "Ürün kodu farklı";
  if (hasSet(a) !== hasSet(b)) return "Tekli / set farkı";
  const ca = a.colors.filter((c) => !NEUTRAL_COLOR.has(c)), cb = b.colors.filter((c) => !NEUTRAL_COLOR.has(c));
  // İki tarafta da geçen renk bağlamdır ("Beyaz Tahta Kalemi Kırmızı" ↔ "… Beyaz Tahta … Mavi"): ortaklar düşülür, kalanlar çelişirse farklı.
  const oa = ca.filter((c) => !cb.includes(c)), ob = cb.filter((c) => !ca.includes(c));
  if (oa.length && ob.length) return `Renk farklı (${oa.join("/")} / ${ob.join("/")})`;
  return null;
}

/** Kod ilişkisi: tam kod eşit / üretici no eşit (güçlü) · ortak önek ama iki tarafın varyant eki farklı (ret) ·
 *  ortak önek, bir taraf eksiz (belirsiz varyant → AI). */
export function codeRelation(a: Terms, b: Terms): { kind: "same" | "variant" | "base"; code: string } | null {
  const fa = a.codes.filter((c) => c.startsWith("f:")).map((c) => c.slice(2)), fb = b.codes.filter((c) => c.startsWith("f:")).map((c) => c.slice(2));
  const same = fa.find((c) => fb.includes(c));
  if (same) return { kind: "same", code: same };
  const art = arts(a).find((x) => arts(b).some((y) => artEq(x, y)));
  if (art) return { kind: "same", code: art };
  const pa = a.codes.filter((c) => c.startsWith("p:")).map((c) => c.slice(2)), pb = new Set(b.codes.filter((c) => c.startsWith("p:")).map((c) => c.slice(2)));
  const shared = pa.filter((c) => pb.has(c)).sort((x, y) => y.length - x.length)[0];
  if (!shared) return null;
  const extA = fa.filter((c) => c.startsWith(shared) && c !== shared), extB = fb.filter((c) => c.startsWith(shared) && c !== shared);
  if (extA.length && extB.length) return { kind: "variant", code: `${extA[0]}/${extB[0]}` };
  return { kind: "base", code: shared };
}

/** Paket adedi (addaki "50 Li", "12'li", "100 adet"); yoksa 1. Fiyatlar paket fiyatıdır → birim = fiyat / paket. */
export function packOf(nums: Record<string, string> | null | undefined): number {
  const n = Number(nums?.pack);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : 1;
}
/** Adet (birim) fiyatı: paket net maliyeti / paket adedi. */
export const unitCost = (cost: number | null | undefined, pack: number) => (cost == null ? null : Math.round((cost / Math.max(1, pack)) * 10000) / 10000);

/** Kelime Jaccard benzerliği. */
export function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sb = new Set(b);
  const inter = a.filter((t) => sb.has(t)).length;
  return inter / (a.length + b.length - inter);
}

export type MatchMethod = "gtin" | "model" | "name";
export type MatchVerdict = "accept" | "ai" | "reject";
export interface PairInput {
  a: { terms: Terms; brand: string; gtin: string; netCost: number | null };
  b: { terms: Terms; brand: string; gtin: string; netCost: number | null };
  /** Veritabanının trigram benzerliği (aday üretiminden), yoksa 0. */
  trgm?: number;
}
export interface PairResult { method: MatchMethod; score: number; verdict: MatchVerdict; reasons: string[] }

export const NAME_ACCEPT = 0.86;
export const NAME_AI = 0.62;
export const PRICE_RATIO_SUSPECT = 3;
/** Barkod aynı ama ad benzerliği bunun altında (ve fiyat şüpheli) → barkod hatası olabilir. */
export const GTIN_NAME_SUSPECT = 0.15;

export const gtinNorm = (g: string | null | undefined) => (g ?? "").replace(/\s+/g, "").replace(/^0+/, "");

/** İki farklı tedarikçi ürünü için karar. Barkod kesin (ret kuralı uygulanmaz); diğerleri çelişki/fiyat kontrolünden geçer. */
export function scorePair(p: PairInput): PairResult | null {
  const { a, b } = p;
  const ga = gtinNorm(a.gtin), gb = gtinNorm(b.gtin);
  // Fiyat şüphesi BİRİM fiyatla: "50 Li" ₺220 ile tekli ₺5 aynı ürünün paketi olabilir (adet ₺4,40 ↔ ₺5).
  const ua = unitCost(a.netCost, packOf(a.terms.nums)), ub = unitCost(b.netCost, packOf(b.terms.nums));
  const ratio = ua && ub && ua > 0 && ub > 0 ? Math.max(ua, ub) / Math.min(ua, ub) : 1;
  if (ga.length >= 8 && ga === gb) {
    // Tedarikçi barkod hatası (ör. işlemciye çanta barkodu girilmiş): ad neredeyse hiç örtüşmüyor VE fiyat 3 kattan fazla
    // farklıysa kesin sayma → AI hakemi / kullanıcı onayı. Yalnız ad farkı yetmez (kısaltma/İngilizce adlar çok).
    if (ratio > PRICE_RATIO_SUSPECT && jaccard(a.terms.tokens, b.terms.tokens) < GTIN_NAME_SUSPECT)
      return { method: "gtin", score: 0.7, verdict: "ai", reasons: ["Barkod aynı", `Ad çok farklı ve fiyat ${ratio.toFixed(1)} kat — barkod hatası olabilir`] };
    return { method: "gtin", score: 1, verdict: "accept", reasons: ["Barkod aynı"] };
  }

  const conflict = conflictOf(a.terms, b.terms);
  const brandOk = !a.brand || !b.brand || a.brand === b.brand;
  const priceNote = ratio > PRICE_RATIO_SUSPECT ? `Birim fiyat farkı ${ratio.toFixed(1)} kat — şüpheli` : null;

  const rel = codeRelation(a.terms, b.terms);
  if (rel && brandOk) {
    const label = rel.code.toUpperCase();
    if (rel.kind === "variant") return { method: "model", score: 0, verdict: "reject", reasons: [`Aynı seri, farklı varyant (${label})`] };
    if (conflict) return { method: "model", score: 0, verdict: "reject", reasons: [`Model kodu ${label}`, conflict] };
    if (rel.kind === "base") return { method: "model", score: 0.75, verdict: "ai", reasons: [`Model kodu ${label} ortak, varyant belirsiz`, ...(priceNote ? [priceNote] : [])] };
    const reasons = [`Model kodu ${label} aynı`, a.brand && b.brand ? "Marka aynı" : "Marka biri boş"];
    if (priceNote) return { method: "model", score: 0.8, verdict: "ai", reasons: [...reasons, priceNote] };
    return { method: "model", score: 0.95, verdict: "accept", reasons };
  }

  // İsim katmanı yalnız iki markası da dolu ve aynı ise (markasız isim eşleşmesi çok gürültülü).
  if (!a.brand || !b.brand || a.brand !== b.brand) return null;
  // Farklı model kodları açıkça farklı ürün (ör. DX-120B ↔ DX-120ST).
  const fullCodes = (t: Terms) => t.codes.filter((c) => c.startsWith("f:"));
  if (fullCodes(a.terms).length && fullCodes(b.terms).length && !rel) return null;
  const j = jaccard(a.terms.tokens, b.terms.tokens);
  const score = Math.round((0.55 * (p.trgm ?? j) + 0.45 * j) * 1000) / 1000;
  if (score < NAME_AI) return null;
  if (conflict) return { method: "name", score, verdict: "reject", reasons: [`Ad benzerliği %${Math.round(score * 100)}`, conflict] };
  const reasons = [`Ad benzerliği %${Math.round(score * 100)}`, "Marka aynı"];
  // Yalnız isimden eşleşmede fiyat 3 kattan fazla farklıysa büyük olasılıkla farklı paket/ürün → AI'a gönderme, reddet.
  if (priceNote) return { method: "name", score, verdict: "reject", reasons: [...reasons, priceNote] };
  // Ad tek kelimeye iniyorsa (ör. "Numaratör") benzerlik %100 çıkar ama bilgi taşımaz → kesin sayma.
  const shared = a.terms.tokens.filter((w) => b.terms.tokens.includes(w)).length;
  // İki tarafta da hacim/ağırlık var ama ortak birim yok ("40 ml" ↔ "55 g") → kesin sayma.
  const SIZE = ["ml", "l", "g", "kg"];
  const sa = SIZE.filter((u) => a.terms.nums[u] !== undefined), sb = SIZE.filter((u) => b.terms.nums[u] !== undefined);
  const sizeUnclear = sa.length > 0 && sb.length > 0 && !sa.some((u) => sb.includes(u));
  return { method: "name", score, verdict: score >= NAME_ACCEPT && shared >= 2 && !sizeUnclear ? "accept" : "ai", reasons: sizeUnclear ? [...reasons, "Ölçü birimi farklı (ml / g)"] : reasons };
}

/** XML net maliyet (TL, KDV hariç): TL karşılığı × feed iskontoları (feed'de iskonto açıksa). */
export function netCost(priceConverted: number | null, discounts: (number | null)[], discountsEnabled: boolean): number | null {
  // 0,10 ₺ altı fiyatlar tedarikçi veri hatası (0,01 vb.) → maliyet yok sayılır.
  if (priceConverted == null || !Number.isFinite(priceConverted) || priceConverted < 0.1) return null;
  const f = discountsEnabled ? discounts.reduce<number>((acc, d) => acc * (1 - (Number(d) || 0) / 100), 1) : 1;
  return Math.round(priceConverted * f * 100) / 100;
}
