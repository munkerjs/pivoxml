// Uyumlu ürünler — yapay zeka eşleştirmesinin SAF çekirdeği (DB/IO yok; worker işi + testler kullanır).
// Akış: kategori haritası (AI önerir, kullanıcı onaylar) → cihaz başına aday seçimi (marka/kod/isim) → AI yalnız
// numaralı adaylardan seçer → öneri onay kuyruğuna düşer. AI katalog dışı ürün uyduramaz: numara dışı yanıt atılır.
import { brandNorm, fold } from "../competition/match";
import { KIND_META, safeKey, type CompatKind } from "./engine";

export interface AiCard { id: string; name: string; brand: string | null; category: string | null; sku?: string | null }
export interface MapPair { device: string; supply: string; kindKey: string; label: string; reverseLabel: string }
export interface ScanPick { i: number; reason: string; confidence: number }

/** Tarama girdisi sürümü: istem/aday mantığı değişince artır → tüm cihazlar yeniden taranır. */
export const SCAN_VERSION = "1";
export const MAX_CANDIDATES = 40;
/** Bu güvenin altındaki seçimler öneriye girmez. */
export const MIN_CONFIDENCE = 60;

const KEY_TO_KIND = new Map<string, CompatKind>((Object.entries(KIND_META) as [CompatKind, (typeof KIND_META)[CompatKind]][]).map(([k, m]) => [m.key, k]));

/** AI'ın tür anahtarı → grup türü. Kural motorunun anahtarlarıyla aynıysa (etiket/sarf/laminasyon/murekkep) aynı gruba
 *  yazılır (elle/kural grubuyla birleşir); değilse "ai-<slug>". */
export function normalizeKindKey(key: string): CompatKind | string {
  const k = safeKey(key ?? "");
  const known = KEY_TO_KIND.get(k);
  if (known) return known;
  return `ai-${(key ?? "").trim() ? k : "uyumlu"}`.slice(0, 40);
}

// Google Merchant "yanlış beyan": kutu başlığında orijinallik/abartı iddiası olmaz.
const BANNED = [/\b(orijinal|original|orjinal)\w*/giu, /%\s*100|100\s*%/gu, /\ben (iyi|ucuz|uygun fiyatl\w*)\b/giu, /\bgaranti\w*\b/giu];
export function cleanLabel(s: string): string {
  let t = String(s ?? "");
  for (const re of BANNED) t = t.replace(re, " ");
  t = t.replace(/\s+/g, " ").trim();
  if (!t) return "";
  return (t.charAt(0).toLocaleUpperCase("tr-TR") + t.slice(1)).slice(0, 80);
}

/** Kategori haritası istemi: kategoriler numaralı verilir, AI numara çiftleri döner (az token, uydurma kategori yok). */
export function buildMapPrompt(categories: { path: string; count: number }[]): { system: string; user: string } {
  const system = `Sen e-ticaret katalog uzmanısın. Bir mağazanın kategori listesi verilir (numara) yol (ürün sayısı).
Görev: CİHAZ / ana ürün kategorilerini, onunla birlikte kullanılan SARF, YEDEK PARÇA ya da AKSESUAR kategorileriyle eşleştir
(ör. Yazıcılar → Toner Kartuşları, Etiket Makineleri → Etiket Şeritleri, Süpürgeler → Süpürge Torbaları, Telefonlar → Telefon Kılıfları).
Kurallar: Yalnız gerçek "birlikte kullanılır / takılır / doldurulur" ilişkisi. Aynı türden ürünleri (iki kalem kategorisi) ya da yalnız
benzer konudaki kategorileri EŞLEŞTİRME. Bir cihaz birden çok sarf kategorisine bağlanabilir. "key" kısa Türkçe tür adı (ör. "toz torbası");
yazıcı sarfı için "sarf", etiket için "etiket", laminasyon filmi için "laminasyon", kalem mürekkebi için "murekkep" kullan.
"label" cihaz sayfasındaki kutu başlığı (ör. "Bu süpürgeyle uyumlu torbalar"), "rev" sarf sayfasındaki ters başlık (ör. "Bu torbayla uyumlu süpürgeler").
Başlıklarda "orijinal", "%100", "en iyi", "en ucuz", "garanti" YAZMA. En fazla 200 çift.
Yalnız JSON döndür: {"pairs":[{"d":0,"s":1,"key":"etiket","label":"…","rev":"…"}]}`;
  const user = categories.map((c, i) => `${i}) ${c.path} (${c.count})`).join("\n");
  return { system, user };
}

function parseJson(raw: string): unknown {
  const s = String(raw ?? "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

/** Harita yanıtını doğrula: numara aralıkta, cihaz ≠ sarf, çift tekil; başlıklar temizlenir. */
export function parseMapPairs(raw: string, categories: string[]): MapPair[] {
  const j = parseJson(raw) as { pairs?: { d?: unknown; s?: unknown; key?: unknown; label?: unknown; rev?: unknown }[] } | null;
  const out: MapPair[] = [];
  const seen = new Set<string>();
  for (const p of j?.pairs ?? []) {
    const d = Number(p?.d), s = Number(p?.s);
    if (!Number.isInteger(d) || !Number.isInteger(s) || d === s || d < 0 || s < 0 || d >= categories.length || s >= categories.length) continue;
    const k = `${d}|${s}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      device: categories[d], supply: categories[s], kindKey: normalizeKindKey(String(p.key ?? "")),
      label: cleanLabel(String(p.label ?? "")) || "Uyumlu ürünler", reverseLabel: cleanLabel(String(p.rev ?? "")) || "Uyumlu cihazlar",
    });
  }
  return out;
}

// Ürün adında her yerde geçen, ayırt etmeyen sözcükler.
const STOP = new Set(["icin", "ile", "ve", "uyumlu", "uyumludur", "makinesi", "makinasi", "makine", "makina", "cihaz", "cihazi", "adet", "li", "lu",
  "siyah", "beyaz", "renkli", "mavi", "kirmizi", "yesil", "sari", "seti", "set", "paket", "yeni", "model", "orijinal", "muadil", "the", "for", "and"]);
function tokens(s: string): string[] {
  return fold(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP.has(t));
}
const isCode = (t: string) => /\d/.test(t);
// Havuz kartının sözcükleri cihazdan cihaza değişmez: binlerce cihaz × binlerce aday için bir kez hesapla.
const tokCache = new WeakMap<AiCard, { toks: string[]; flat: string }>();
function cardTokens(c: AiCard): { toks: string[]; flat: string } {
  let v = tokCache.get(c);
  if (!v) { v = { toks: [...new Set(tokens(`${c.name} ${c.brand ?? ""}`))], flat: fold(c.name).replace(/[^a-z0-9]/g, "") }; tokCache.set(c, v); }
  return v;
}

/** Cihaz için aday sarflar. Havuz küçükse hepsi; büyükse marka (+3), ortak model kodu (+2/kod) ve ortak anlamlı sözcük (+1)
 *  puanıyla en iyi `max` — hiç ortak noktası olmayan elenir. Cihazın kendisi asla aday olmaz. */
export function pickCandidates<T extends AiCard>(device: AiCard, pool: T[], max = MAX_CANDIDATES): T[] {
  const list = pool.filter((c) => c.id !== device.id);
  if (list.length <= max) return list;
  const db = brandNorm(device.brand);
  const dt = new Set(tokens(device.name).filter((t) => !db || t !== db));
  const scored = list.map((c) => {
    const { toks, flat } = cardTokens(c);
    let score = 0;
    if (db && (brandNorm(c.brand) === db || toks.includes(db) || flat.includes(db))) score += 3;
    for (const t of toks) if (dt.has(t)) score += isCode(t) ? 2 : 1;
    return { c, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? -1 : 1));
  return scored.slice(0, max).map((x) => x.c);
}

/** Tarama istemi: cihaz + numaralı adaylar; AI yalnız numara seçer. */
export function buildScanPrompt(device: AiCard, candidates: AiCard[]): { system: string; user: string } {
  const system = `Sen ürün uyumluluğu uzmanısın. Bir CİHAZ (ana ürün) ve numaralı ADAY ürünler verilir.
Görev: Bu cihazla GERÇEKTEN birlikte kullanılabilen (sarf, yedek parça, takılan aksesuar, dolum) adayları seç.
Kurallar: Model/seri uyumunu bildiğin bilgiye göre değerlendir (ör. Dymo LabelManager D1 şerit kullanır, LetraTag LT şerit kullanır).
Farklı sistem/ölçü/model için olanı SEÇME. Emin değilsen SEÇME. Yalnız listedeki numaraları kullan; listede olmayan ürün önerme.
"reason" Türkçe, en fazla 12 kelime, uyum gerekçesi. "confidence" 0-100.
Yalnız JSON döndür: {"picks":[{"i":0,"reason":"…","confidence":90}]}  (uyumlu yoksa {"picks":[]})`;
  const line = (c: AiCard) => `${c.name}${c.brand ? ` [${c.brand}]` : ""}${c.sku ? ` (SKU ${c.sku})` : ""}`;
  const user = `CİHAZ: ${line(device)}${device.category ? ` — kategori: ${device.category}` : ""}\nADAYLAR:\n${candidates.map((c, i) => `${i}) ${line(c)}`).join("\n")}`;
  return { system, user };
}

/** Tarama yanıtını doğrula: numara aralıkta, tekil, güven ≥ MIN_CONFIDENCE (yoksa 70 sayılır). */
export function parseScanPicks(raw: string, n: number): ScanPick[] {
  const j = parseJson(raw) as { picks?: { i?: unknown; reason?: unknown; confidence?: unknown }[] } | null;
  const out: ScanPick[] = [];
  const seen = new Set<number>();
  for (const p of j?.picks ?? []) {
    const i = Number(p?.i);
    if (!Number.isInteger(i) || i < 0 || i >= n || seen.has(i)) continue;
    const c = p.confidence == null ? 70 : Math.max(0, Math.min(100, Math.round(Number(p.confidence))));
    if (!Number.isFinite(c) || c < MIN_CONFIDENCE) continue;
    seen.add(i);
    out.push({ i, reason: String(p.reason ?? "").trim().slice(0, 200), confidence: c });
  }
  return out;
}

/** Cihazın tarama girdisi özeti (FNV-1a): ad/marka/kategori ya da aday kümesi değişmedikçe tekrar sorulmaz. */
export function scanHash(device: AiCard, candidateIds: string[]): string {
  const s = `v${SCAN_VERSION}|${device.name}|${device.brand ?? ""}|${device.category ?? ""}|${[...candidateIds].sort().join(",")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
