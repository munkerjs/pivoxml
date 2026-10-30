// Uyumlu ürünler — saf eşleştirme motoru (DB/IO yok; sunucu eylemi ve testler kullanır).
// "Cihaz" (yazıcı, etiket makinesi, laminasyon makinesi, beyaz tahta kalemi) ile "sarf" (toner/kartuş/mürekkep/şerit,
// etiket/şerit, laminasyon filmi, dolum mürekkebi) kartları arasında uyumluluk ÖNERİSİ üretir; kullanıcı onaylar.
//
// Kurallar gerçek katalogdan (Lider/Faks) çıkarıldı:
//  • Yazıcı ↔ toner/kartuş: sarfın adı/açıklaması yazıcının MODEL KODUNU anar ("HP M125 / M127 Uyumlu", "Mfc-j2320-j2720",
//    "Taskalfa 2552-2553ci"). Yazıcı kodunun harf ekli varyantı da sayılır (toner "M125" ↔ yazıcı "M125nw"). Marka şartı:
//    yazıcının markası sarfta geçmeli (muadil "PRINTPEN Muadil Toner HP 106A" da HP'yi anar).
//  • Etiket makinesi ↔ etiket/şerit: AİLE ile (Dymo D1 / LetraTag / LabelWriter / XTL, Brother TZe / DK, Casio XR).
//  • Laminasyon makinesi ↔ film/poşet: makinenin kâğıt boyu ve altındaki filmler (A3 makine → A3, A4, A5…); makine
//    mikron sınırı yazıyorsa daha kalın film önerilmez.
//  • Beyaz tahta kalemi ↔ dolum mürekkebi: aynı marka.
import { brandNorm, fold } from "../competition/match";

export type CompatKind = "printer" | "label" | "laminator" | "marker";

/** Tema "_pm_related" grup kimliği + başlıklar (Merchant: "orijinal" vb. iddia yok). */
export const KIND_META: Record<CompatKind, { key: string; label: string; reverseLabel: string; title: string }> = {
  printer: { key: "sarf", label: "Bu yazıcıyla uyumlu kartuş ve tonerler", reverseLabel: "Uyumlu yazıcılar", title: "Yazıcı → kartuş / toner" },
  label: { key: "etiket", label: "Bu makineyle uyumlu etiketler", reverseLabel: "Bu etiketle uyumlu makineler", title: "Etiket makinesi → etiket / şerit" },
  laminator: { key: "laminasyon", label: "Uyumlu laminasyon filmleri", reverseLabel: "Bu filmle uyumlu makineler", title: "Laminasyon makinesi → film" },
  marker: { key: "murekkep", label: "Doldurmak için uyumlu mürekkepler", reverseLabel: "Bu mürekkeple doldurulabilen kalemler", title: "Tahta kalemi → dolum mürekkebi" },
};

export interface CompatCard { id: string; name: string; sku?: string | null; brand?: string | null; category?: string | null; description?: string | null; stock?: number | null }
export interface CompatMatch { targetId: string; score: number; reason: string }
export interface CompatSuggestion { anchorId: string; kind: CompatKind; items: CompatMatch[] }

export const MAX_ITEMS = 60;

const has = (t: string, re: RegExp) => re.test(t);
// Sarf ifadeleri (cihaz sanılmasın): "Yazıcı Etiketi", "Kartuş", "Toner", "Şerit"…
const PRINTER_SUPPLY = /\b(toner|tonerl|kartus|kartusu|murekkep|murekkebi|drum|fotokondukt|developer|ribon|ribbon|ttr|serit|seridi|kafa|refill|dolum)\w*/;
const PRINTER_DEVICE = /\b(yazici|yazicisi|printer|fotokopi makin|cok fonksiyonlu|faks makin|plotter)\w*/;
// Yazıcı AKSESUARI (cihaz değil): Türkçe ekli halleri de yakala ("Yazıcı Kağıdı", "Kablosu", "Standı", "Masası", "Rulosu").
const NOT_PRINTER = /\b(dvd|cd|blu ?ray|3d|kablo\w*|kagi[td]\w*|masa\w*|stand\w*|sehpa\w*|etiket\w*|rulo\w*|kilif\w*|canta\w*|adaptor\w*|sunucu\w*)/;
const LABEL_SUPPLY = /\b(etiketi|etiket(?!\s*(makine|makina|yazici))|seridi|serit|kaset|tze|tz-|dk-\d|xr-\d|letratag|d1)\b/;
// "P-Touch" tek başına cihaz DEĞİL (şerit adlarında da geçer: "BROTHER P-Touch TZE-231 … ETIKET (12mm x 8m)").
const LABEL_DEVICE = /\b(etiket(leme)? (makine|makina|yazici)\w*|label ?(manager|writer|maker)|labelmanager|labelwriter|p-?touch \S+ (makine|makina|yazici)\w*)/;
// Sarf kanıtı: şerit/etiket kodu ya da rulo ölçüsü ("12mm x 8m") — cihaz adında bunlar olmaz.
const LABEL_SUPPLY_HINT = /\b(tze|tz-|dk-?\d|xr-?\d|m-?tape|etikete|etiketi|seridi|serit|kartus\w*|kaset\w*)|\d+\s*mm\s*x\s*\d+(\.\d+)?\s*m\b|\d+\s*x\s*\d+\s*mm|\b\d{2,4}\s*(li|lu|adet)\b|\bcok amacli etiket|\betiket\s+\d/;
const LAMI_DEVICE = /\b(laminasyon makin|laminasyon makina|laminator|laminatör)\w*/;
const LAMI_SUPPLY = /\blaminasyon (film|poset|posed|kagid)\w*/;
const MARKER_DEVICE = /\btahta kalem\w*/;
const MARKER_SUPPLY = /\b(murekkep|murekkebi|refil|refill|dolum)\b/;

/** Kartın türü: cihaz mı sarf mı, hangi aile. Tanınmazsa null. */
export function classify(c: CompatCard): { role: "device" | "supply"; kind: CompatKind } | null {
  const t = fold(`${c.name} ${c.category ?? ""}`);
  // "Mürekkep püskürtmeli / tanklı yazıcı" cihaz tarifidir, sarf değil.
  const name = fold(c.name).replace(/murekkep puskurtme\w*|murekkep tankl\w*|tankli|(toner|kartus) dahil/g, " ");
  if (has(name, LAMI_SUPPLY)) return { role: "supply", kind: "laminator" };
  if (has(name, LAMI_DEVICE)) return { role: "device", kind: "laminator" };
  if (has(name, MARKER_DEVICE)) return { role: has(name, MARKER_SUPPLY) ? "supply" : "device", kind: "marker" };
  if (has(name, /\b(tahta|board|marker)\b/) && has(name, MARKER_SUPPLY)) return { role: "supply", kind: "marker" };
  if (has(name, LABEL_DEVICE) && !has(name, LABEL_SUPPLY_HINT)) return { role: "device", kind: "label" };
  if ((has(name, LABEL_SUPPLY) || has(name, LABEL_SUPPLY_HINT)) && !has(name, /\b(makine|makina)\w*/) && (has(t, /etiket|label|dymo|letratag|p-?touch|\btze|\bdk-|\bxr-/))) return { role: "supply", kind: "label" };
  if (has(name, /serit metre|metre serit|\bmezura/)) return null; // ölçü şeridi, yazıcı şeridi değil
  if (has(name, PRINTER_SUPPLY)) return { role: "supply", kind: "printer" };
  if (has(name, PRINTER_DEVICE) && !has(name, NOT_PRINTER)) return { role: "device", kind: "printer" };
  return null;
}

const GENERIC_CODE = /^(usb\d*|wifi\d*|a\d|b\d|c\d|cl\d|rs\d+|ip\d+|db\d+|mm\d*|\d+(dpi|mm|ml|gr|mic|mikron|k|sayfa|ppm|v|w))$/;
/** Model kodları: harf+rakam, ≥3 karakter; tireli diziler hem bütün hem parça olarak ("mfc-j2320" → mfcj2320, j2320). */
export function modelCodes(text: string): string[] {
  const out = new Set<string>();
  const raw = fold(text).replace(/[()/,;+&|]/g, " ");
  for (const m of raw.matchAll(/[a-z0-9]+(?:-[a-z0-9]+)*/g)) {
    const parts = m[0].split("-").filter(Boolean);
    const cands = [parts.join(""), ...parts];
    // "2552-2553ci" gibi ortak önekli seri: kısa kuyruk öncekinin önekiyle tamamlanır ("taskalfa 2552-2553ci").
    for (const c of cands) if (c.length >= 3 && /[a-z]/.test(c) && /\d/.test(c) && !GENERIC_CODE.test(c)) out.add(c);
    for (const c of parts) if (/^\d{3,5}[a-z]{0,3}$/.test(c)) out.add(c); // çıplak seri no (Taskalfa 2552, Lq 690)
  }
  return [...out];
}

/** Cihaz kodunun aranacak biçimleri: kendisi + sondaki 1–3 harf eki atılmış hali (m125nw → m125n, m125). */
function deviceKeys(code: string): string[] {
  const keys = [code];
  const m = /^(.*\d)([a-z]{1,3})$/.exec(code);
  if (m && m[1].length >= 3 && /[a-z]/.test(m[1])) keys.push(m[1]);
  if (m && m[2].length > 1) for (let i = 1; i < m[2].length; i++) keys.push(m[1] + m[2].slice(0, i));
  return [...new Set(keys)];
}

const LABEL_FAMILIES: { id: string; device: RegExp; supply: RegExp; brand: string }[] = [
  { id: "dymo-letratag", device: /letratag|\blt-?100/, supply: /letratag/, brand: "dymo" },
  { id: "dymo-labelwriter", device: /label ?writer|\blw ?\d{3}|\blw550/, supply: /\blw\b|label ?writer|\b99(010|012|013|014|015|017|018|019)\b|\b11354\b|s07224\d\d|s0722(37|40|46|52|56|60)/, brand: "dymo" },
  { id: "dymo-xtl", device: /\bxtl\b/, supply: /\bxtl\b/, brand: "dymo" },
  { id: "dymo-d1", device: /label ?manager|\blm ?\d{3}|\bd1\b/, supply: /\bd1\b|\b(40|41|43|45|53)\d{3}\b/, brand: "dymo" },
  { id: "brother-tze", device: /p-?touch|\bpt-?[a-z0-9]+/, supply: /\btze\b|\btz-|\btze-/, brand: "brother" },
  { id: "brother-dk", device: /\bql-?\d+/, supply: /\bdk-?\d+/, brand: "brother" },
  { id: "casio-xr", device: /casio|kl-?\d+/, supply: /\bxr-?\d+/, brand: "casio" },
];

/** Laminasyon: kâğıt boyu (A3/A4/A5/A6 — sayı BÜYÜDÜKÇE kâğıt KÜÇÜLÜR) ve mikron. A-boyu yazmayan film mm ölçüsünden
 *  çevrilir (uzun kenar: ≤160 → A6/kart, ≤230 → A5, ≤320 → A4, ≤450 → A3, üstü A2) — "303x426 mm" A3'tür, "küçük" değil. */
function laminatorSpec(text: string): { size: number | null; mic: number | null } {
  const t = fold(text);
  const size = /\ba([2-6])\b/.exec(t);
  const mic = /(\d{2,3})\s*(mic|mikron|mıc)\b/.exec(t);
  let a = size ? Number(size[1]) : null;
  if (a == null) {
    const dim = /\b(\d{2,3})\s*[x*×]\s*(\d{2,3})\s*(mm)?\b/.exec(t);
    if (dim) {
      const long = Math.max(Number(dim[1]), Number(dim[2]));
      a = long <= 160 ? 6 : long <= 230 ? 5 : long <= 320 ? 4 : long <= 450 ? 3 : 2;
    }
  }
  return { size: a, mic: mic ? Number(mic[1]) : null };
}

const COLOR_WORDS = ["siyah", "mavi", "kirmizi", "yesil", "turuncu", "mor", "pembe", "kahverengi", "sari", "lacivert", "gri"];
const brandOf = (c: CompatCard) => brandNorm(c.brand) || brandNorm(fold(c.name).split(/\s+/)[0]);
const textOf = (c: CompatCard) => fold(`${c.name} ${c.description ?? ""}`);

/** Tüm kartlardan öneri grupları (cihaz başına tür başına bir grup; en çok MAX_ITEMS bağlantı). */
export function suggestCompat(cards: CompatCard[]): CompatSuggestion[] {
  const devices: { c: CompatCard; kind: CompatKind }[] = [];
  const supplies: Record<CompatKind, CompatCard[]> = { printer: [], label: [], laminator: [], marker: [] };
  for (const c of cards) {
    const k = classify(c);
    if (!k) continue;
    if (k.role === "device") devices.push({ c, kind: k.kind });
    else supplies[k.kind].push(c);
  }

  // Yazıcı sarfları: model kodu → sarf listesi (ad + açıklama).
  const codeIndex = new Map<string, CompatCard[]>();
  const supplyText = new Map<string, string>();
  const supplyCodes = new Map<string, Set<string>>();
  for (const s of supplies.printer) {
    const txt = textOf(s);
    supplyText.set(s.id, txt);
    const sc = modelCodes(`${s.name} ${s.description ?? ""}`);
    supplyCodes.set(s.id, new Set(sc));
    for (const code of sc) {
      const list = codeIndex.get(code) ?? [];
      list.push(s);
      codeIndex.set(code, list);
    }
  }

  const out: CompatSuggestion[] = [];
  const stockRank = (c: CompatCard) => ((c.stock ?? 0) > 0 ? 1 : 0);
  const finish = (anchorId: string, kind: CompatKind, items: Map<string, CompatMatch>, byId: Map<string, CompatCard>) => {
    const list = [...items.values()].filter((m) => m.targetId !== anchorId)
      .sort((a, b) => b.score - a.score || stockRank(byId.get(b.targetId)!) - stockRank(byId.get(a.targetId)!) || (a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0))
      .slice(0, MAX_ITEMS);
    if (list.length) out.push({ anchorId, kind, items: list });
  };
  const byId = new Map(cards.map((c) => [c.id, c]));

  for (const { c, kind } of devices) {
    const items = new Map<string, CompatMatch>();
    const dBrand = brandOf(c);
    if (kind === "printer") {
      // Marka adı ve genel sözcükler model kodu sayılmaz; cihazın KENDİ kodları (ad) aranır.
      // Harf+rakam kodu olan cihazda çıplak sayılar (ör. "203 dpi") aranmaz; yalnız kodu olmayan cihazda ("Lq 690").
      const all = modelCodes(c.name).filter((x) => x !== dBrand);
      const alnum = all.filter((x) => /[a-z]/.test(x));
      const codes = alnum.length ? alnum : all;
      for (const code of codes) {
        for (const key of deviceKeys(code)) {
          for (const s of codeIndex.get(key) ?? []) {
            const st = supplyText.get(s.id)!;
            if (dBrand && !st.includes(dBrand) && brandOf(s) !== dBrand) continue; // marka şartı
            // Ek atılmış eşleşme (m125nw → m125): sarf aynı tabanın BAŞKA bir varyantını açıkça anıyorsa (ma4000cix) ve
            // cihazın kendi kodunu anmıyorsa o varyanta özgüdür → önerme (mono MA4000x'e renkli MA4000cix tonerleri gitmesin).
            if (key !== code) {
              const sc = supplyCodes.get(s.id)!;
              if (!sc.has(code) && [...sc].some((x) => x !== key && x.startsWith(key) && x !== code)) continue;
            }
            const prev = items.get(s.id);
            const score = (prev?.score ?? 0) + (key === code ? 2 : 1);
            items.set(s.id, { targetId: s.id, score, reason: prev ? prev.reason : `Model kodu: ${key.toUpperCase()}` });
          }
        }
      }
    } else if (kind === "label") {
      const dt = fold(c.name);
      const maxW = /\b(\d{1,2})\s*mm\b/.exec(dt); // makine en çok şerit genişliği ("12 mm'ye kadar")
      const fams = LABEL_FAMILIES.filter((f) => f.device.test(dt) && (!dBrand || dBrand === f.brand || dt.includes(f.brand)));
      for (const f of fams) {
        for (const s of supplies.label) {
          const st = fold(`${s.name} ${s.category ?? ""}`);
          if (!f.supply.test(st) || !st.includes(f.brand)) continue;
          const w = /\b(\d{1,2})\s*mm\b/.exec(fold(s.name));
          if (maxW && w && Number(w[1]) > Number(maxW[1])) continue; // makineye sığmayan genişlik
          items.set(s.id, { targetId: s.id, score: 2, reason: `Etiket ailesi: ${f.id.replace("-", " ").toUpperCase()}` });
        }
      }
    } else if (kind === "laminator") {
      const d = laminatorSpec(c.name);
      if (d.size == null) continue; // boyutu yazmayan makineye öneri üretilmez (yanlış eşleşme riski)
      for (const s of supplies.laminator) {
        const f = laminatorSpec(s.name);
        if (f.size == null || f.size < d.size) continue; // boyu bilinmeyen ya da makineden büyük film önerilmez
        if (d.mic != null && f.mic != null && f.mic > d.mic) continue;
        const sameBrand = brandOf(s) === dBrand;
        items.set(s.id, { targetId: s.id, score: sameBrand ? 2 : 1, reason: `Boyut: A${d.size} makineye A${f.size} boyu film${f.mic ? ` (${f.mic} mic)` : ""}` });
      }
    } else if (kind === "marker") {
      if (!dBrand) continue;
      for (const s of supplies.marker) {
        if (brandOf(s) !== dBrand && !fold(s.name).includes(dBrand)) continue;
        const sameColor = COLOR_WORDS.some((w) => fold(c.name).includes(w) && fold(s.name).includes(w));
        items.set(s.id, { targetId: s.id, score: sameColor ? 2 : 1, reason: `Aynı marka: ${dBrand}${sameColor ? " · aynı renk" : ""}` });
      }
    }
    finish(c.id, kind, items, byId);
  }
  return out;
}

/** Tema sözleşmesi (_pm_related) grup kimliği: a-z0-9-_; ≤40. */
export const safeKey = (k: string) => fold(k).replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "uyumlu";
