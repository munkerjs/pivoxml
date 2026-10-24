// Rakip ürün keşfi — saf eşleştirme: rakip URL/sitemap başlıkları ↔ bizim yayındaki kartlarımız. Rekabet Analizi'nin
// motorunu (extractTerms + scorePair: model kodu, üretici no, ebat/paket/renk çelişkisi, ad benzerliği) kullanır.
import { brandNorm, extractTerms, fold, gtinNorm, scorePair, type Terms } from "../competition/match";

export interface OurProduct { id: string; name: string; brand: string | null; barcode: string | null; modelNo: string | null }
export interface CompItem { url: string; title: string }
export interface Suggestion { mscId: string; url: string; method: "gtin" | "model" | "name"; score: number; verdict: "accept" | "ai"; reasons: string[] }

/** Çok yaygın kelimeler aday üretiminde kullanılmaz (her ürünle eşleşip aramayı şişirmesin). */
const MAX_TOKEN_DF = 400;
const MAX_CANDIDATES = 25;
/** Ürün başına en çok kaç rakip URL önerilir. */
const PER_PRODUCT = 2;

// URL'de tireler boşluğa dönüşünce model kodu bölünür ("fx-991es" → "fx 991es"): bitişik 2–3 parçanın birleşimini
// (harf+rakam içeren) olası kod olarak ekle. Paket/birim ("50 li", "100 ml") birleşimleri kod sayılmaz.
const UNITISH = /^\d+(li|lu|adet|ad|mm|cm|ml|gr|g|kg|lt|l|mt|m|mah|gb|tb|mb|mbs|kb|mhz|ghz|hz|dpi|mp|w|v|wh|k|yp|yaprak)$/;
function withJoinedCodes(t: Terms, title: string): Terms {
  const raw = fold(title).split(/[^a-z0-9]+/).filter(Boolean);
  const codes = new Set(t.codes);
  for (let n = 2; n <= 3; n++) for (let i = 0; i + n <= raw.length; i++) {
    const j = raw.slice(i, i + n).join("");
    if (j.length >= 4 && j.length <= 16 && /[a-z]/.test(j) && /\d/.test(j) && !UNITISH.test(j)) codes.add(`f:${j}`);
  }
  return { ...t, codes: [...codes] };
}

const termsWith = (name: string, extra: Pick<OurProduct, "brand" | "modelNo">) => extractTerms(name, { brand: extra.brand, mpn: extra.modelNo });

export function matchCompetitorUrls(ours: OurProduct[], items: CompItem[]): Suggestion[] {
  const prods = ours.map((p) => {
    const t = termsWith(p.name, p);
    const g = gtinNorm(p.barcode);
    // Barkod URL'de geçebilir (bazı siteler slug'a ekler) → üretici no gibi kod olarak da ara.
    const codes = g.length >= 8 ? [...t.codes, `a:${g}`] : t.codes;
    return { p, t: { ...t, codes } as Terms, brand: brandNorm(p.brand), gtin: g };
  });
  const codeIdx = new Map<string, number[]>(), tokIdx = new Map<string, number[]>();
  prods.forEach((x, i) => {
    for (const c of x.t.codes) if (c.startsWith("f:") || c.startsWith("a:")) (codeIdx.get(c) ?? codeIdx.set(c, []).get(c)!).push(i);
    for (const w of x.t.tokens) (tokIdx.get(w) ?? tokIdx.set(w, []).get(w)!).push(i);
  });

  const best = new Map<string, Suggestion[]>();
  for (const it of items) {
    const ct = withJoinedCodes(extractTerms(it.title, {}), it.title);
    const flat = fold(it.title).replace(/[^a-z0-9]/g, "");
    const cand = new Map<number, number>();
    for (const c of ct.codes) for (const i of codeIdx.get(c) ?? []) cand.set(i, (cand.get(i) ?? 0) + 10);
    for (const w of ct.tokens) {
      const list = tokIdx.get(w);
      if (!list || list.length > MAX_TOKEN_DF) continue;
      for (const i of list) cand.set(i, (cand.get(i) ?? 0) + 1);
    }
    const top = [...cand].sort((a, b) => b[1] - a[1]).slice(0, MAX_CANDIDATES);
    for (const [i] of top) {
      const o = prods[i];
      // Rakip markası URL'de yazmaz; bizim marka adı başlıkta geçiyorsa aynı marka say (isim katmanı için gerekli).
      const brandIn = o.brand.length >= 3 && flat.includes(o.brand);
      const bt = brandIn ? withJoinedCodes(extractTerms(it.title, { brand: o.p.brand }), it.title) : ct;
      const r = scorePair({
        a: { terms: o.t, brand: o.brand, gtin: o.gtin, netCost: null },
        b: { terms: bt, brand: brandIn ? o.brand : "", gtin: "", netCost: null },
      });
      if (!r || r.verdict === "reject") continue;
      // Rakip URL'sinde marka yoksa (muadil toner vb. başka üretici olabilir) model eşleşmesi de kesin değil; sayfa doğrulaması kesinleştirir.
      const verdict = r.verdict === "accept" && !brandIn && r.method !== "gtin" ? "ai" : r.verdict;
      const s: Suggestion = { mscId: o.p.id, url: it.url, method: r.method, score: r.score, verdict, reasons: verdict !== r.verdict ? [...r.reasons, "Rakip URL'sinde marka yok"] : r.reasons };
      const list = best.get(o.p.id) ?? [];
      list.push(s);
      best.set(o.p.id, list);
    }
  }
  const rank = (s: Suggestion) => (s.verdict === "accept" ? 1 : 0) * 10 + s.score;
  return [...best.values()].flatMap((l) => l.sort((a, b) => rank(b) - rank(a)).slice(0, PER_PRODUCT));
}

/** Sayfa verisiyle (JSON-LD) doğrulama: barkod eşitse kesin; değilse tam adla + markayla yeniden puanla. null = ele. */
export function verifyWithPage(o: OurProduct, page: { name: string | null; gtin: string | null; brand: string | null; mpn: string | null; sku: string | null }): Omit<Suggestion, "mscId" | "url"> | null {
  const og = gtinNorm(o.barcode), pg = gtinNorm(page.gtin);
  if (og.length >= 8 && og === pg) return { method: "gtin", score: 1, verdict: "accept", reasons: ["Barkod aynı (rakip sayfasında)"] };
  if (!page.name) return null;
  const r = scorePair({
    a: { terms: termsWith(o.name, o), brand: brandNorm(o.brand), gtin: og, netCost: null },
    b: { terms: extractTerms(page.name, { brand: page.brand, mpn: page.mpn ?? page.sku }), brand: brandNorm(page.brand), gtin: pg, netCost: null },
  });
  if (!r || r.verdict === "reject") return null;
  return { method: r.method, score: r.score, verdict: r.verdict, reasons: [...r.reasons, "Rakip sayfasıyla doğrulandı"] };
}
