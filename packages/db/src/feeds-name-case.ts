/**
 * Türkçe baş harf büyütmede "I" harfinin doğru küçültülmesi (saf; istemci de import edebilir).
 *
 * Sorun: XML'den BÜYÜK HARF gelen ad ("SCRIKSS DOLMA KALEM") Türkçe kuralla küçültülünce Latin/İngilizce
 * kelimelerdeki "I" → "ı" oluyordu ("Scrıkss", "Eddıng", "Casıo", "Offıce"). Türkçe yazan tedarikçi "i"
 * için "İ" kullanır; düz "I" Türkçe kelimede "ı", yabancı kelimede "i" demektir. Hangisi olduğunu
 * kelimenin yapısından tahmin ederiz:
 *  - Kelimede Ç/Ğ/Ö/Ş/Ü/İ varsa Türkçe yazılmıştır → I = ı.
 *  - Bilinen yabancı kelime/marka sözlüğü → i.
 *  - Türkçede olmayan harf/öbek (W, X, Q, TH, PH, CK, SH, CH, sonda SS/LL/TT/FF) ya da rakamlı kod → i.
 *  - I bir ünlüye bitişikse (CASIO, RAINBOW) → i (Türkçede ünlü yan yana gelmez).
 *  - Ünlü uyumu: önceki ünlü ince (E/İ/Ö/Ü) → i (EDDING, HERITAGE); kalın ama sonraki ünlü ince → i (OFFICE).
 *  - Önünde ünlü yoksa: kelime iki ünsüzle başlıyorsa (SCRIKSS, PRINT) → i; aksi halde sonraki ünlüye bakılır.
 *  - Kalan durumlar Türkçe kabul edilir → ı (KIRMIZI, SARI, DOSYASI).
 * Tahmin %100 değildir (ör. Pilot): eksikler sözlüğe ya da kullanıcının onayladığı kelime düzeltmelerine
 * (tenant sözlüğü, `applyNameWordFixes`) bırakılır.
 */

const VOWELS = new Set("AEIİOÖUÜ");
const FRONT = new Set("EİÖÜ");
const TR_LETTERS = /[ÇĞÖŞÜİ]/;
const FOREIGN_MARKERS = /[WXQ]|TH|PH|CK|SH|CH|(SS|LL|TT|FF)$/;

/** Bilinen yabancı kelimeler/markalar (ASCII büyük harf). Kural yanılıyorsa buraya ekle. */
const FOREIGN_WORDS = new Set([
  "PILOT", "BIC", "UNI", "STABILO", "ROTRING", "KINGSTON", "PRITT", "PHILIPS", "LOGITECH", "SANDISK",
  "MITSUBISHI", "TOSHIBA", "HITACHI", "NIKON", "CANON", "CASIO", "EDDING", "SCRIKSS", "OFFICE", "TWIST",
  "HERITAGE", "MINI", "MAXI", "DIGITAL", "PRINT", "PRINTER", "INK", "INKJET", "PIXMA", "TRIO", "DUO",
  "CLIP", "SILVER", "GOLD", "PINK", "WHITE", "BLACK", "LINE", "LINER", "FINE", "FINELINER", "MARKER",
  "STICK", "STICKY", "PAPIER", "DIN", "MILAN", "STAEDTLER", "TOMBOW", "PENTEL", "ZEBRA", "LAMY",
  "PARKER", "WATERMAN", "SHEAFFER", "FABER", "CASTELL", "MAPED", "PELIKAN", "KOH", "NOOR", "ARTLINE",
  "KRAFT", "ORIGINAL", "PREMIUM", "CLASSIC", "BASIC", "SLIM", "SLIMLINE", "PRO", "PLUS", "ULTRA",
  "MAGIC", "MATIC", "MATIK", "SPIRAL", "VINIL", "VINYL", "RIBBON", "LIGHT", "BRIGHT", "TRIPLE", "TRIM",
  "GRIP", "RING", "SPRING", "STRING", "SMART", "SIGNO", "KIDS", "KID", "MIX", "MIXED", "IDEAL", "ID",
  "WIFI", "HDMI", "USB", "LED", "LCD", "APPLE", "XIAOMI", "HUAWEI", "SAMSUNG", "LENOVO", "ASUS",
  "INDIGO", "UNICORN", "UNIT", "UNITY", "GIGABIT", "FUJITSU", "TI", "GI", "PGI", "CLI", "PFI", "INTEL", "BROTHER", "EPSON", "RICOH", "KYOCERA", "OKI", "PANASONIC", "SIEMENS", "BOSCH", "VITRA",
]);

/** Kuralın yabancı sandığı TÜRKÇE kelimeler (birleşik kelimeler: ALTI+GEN). Yanlış "i" çıkarsa buraya ekle. */
const TURKISH_WORDS = new Set(["ALTIGEN", "AYDINGER", "BEŞGEN", "SEKIZGEN", "ALTIGENLI"]);

/** Model kodu içinde de Türkçe kalması gereken kısa kelimeler. */
const SHORT_TURKISH = new Set(["SARI", "ALTIN", "AYI", "KIZ", "KAPI", "YAZI", "ISI", "KISA", "ACIK", "SIVI", "KALIN", "IKILI", "TAKIM", "YARI", "ADIM", "KILIF", "KASA", "IPLIK"]);

const trUpper = (s: string) => s.replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
const trLower = (s: string) => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
const asciiUpper = (s: string) => trUpper(s).replace(/İ/g, "I");

/** Büyük harfli tek harf öbeğindeki (yalnız harf) her "I" için küçük karşılığını ("i" | "ı") bulur. */
function decideRun(run: string, forceForeign: boolean): ("i" | "ı")[] {
  const out: ("i" | "ı")[] = [];
  const isI = (c: string) => c === "I";
  const turkish = TR_LETTERS.test(run) || TURKISH_WORDS.has(asciiUpper(run));
  const foreign = forceForeign || FOREIGN_WORDS.has(asciiUpper(run)) || FOREIGN_MARKERS.test(run);
  const decisions = new Map<number, "i" | "ı">();
  for (let k = 0; k < run.length; k++) {
    if (!isI(run[k])) continue;
    let d: "i" | "ı";
    if (turkish) d = "ı";
    else if (foreign) d = "i";
    else {
      const prevC = run[k - 1], nextC = run[k + 1];
      if ((prevC && VOWELS.has(prevC)) || (nextC && VOWELS.has(nextC))) d = "i";
      else {
        let pv = -1;
        for (let j = k - 1; j >= 0; j--) if (VOWELS.has(run[j])) { pv = j; break; }
        let nv: string | undefined;
        for (let j = k + 1; j < run.length; j++) if (VOWELS.has(run[j])) { nv = run[j]; break; }
        const nextFront = nv !== undefined && FRONT.has(nv) && nv !== "İ";
        if (pv >= 0) {
          const p = run[pv];
          if (isI(p)) d = decisions.get(pv) === "i" || nextFront ? "i" : "ı";
          else d = FRONT.has(p) || nextFront ? "i" : "ı";
        } else {
          d = k >= 2 || nextFront ? "i" : "ı"; // önünde ≥2 ünsüz (SCR-, PR-) → yabancı
        }
      }
    }
    decisions.set(k, d);
    out.push(d);
  }
  return out;
}

const ROMAN = /^(I{2,3}|IV|VI{1,3}|IX|XI{1,3})$/;

/** Tek kelimenin (boşluksuz parça) baş harfini büyütüp kalanını Türkçe/yabancı ayrımıyla küçültür. */
export function titleWordTR(word: string): string {
  if (!word) return word;
  const up = trUpper(word);
  if (ROMAN.test(up)) return up; // "II", "IV" → olduğu gibi (eskiden "Iı")
  const lowerChars = [...trLower(up)];
  const runs: { index: number; run: string }[] = [];
  const runRe = /\p{L}+/gu;
  let m: RegExpExecArray | null;
  while ((m = runRe.exec(up))) runs.push({ index: m.index, run: m[0] });
  const tokenTurkish = TR_LETTERS.test(up);
  const isDigit = (c: string | undefined) => !!c && c >= "0" && c <= "9";
  // Rakama BİTİŞİK harf öbeği kod sayılır (MI500, 3IN1, 4GD3P8CDIL, 120RII) → yabancı. Ama rakamdan sonra
  // kelime SONUNDA gelen kısa ek Türkçedir ("6LI" = 6'lı, "6-LI", "30LU", "2LIK") → normal kurala bırakılır.
  const isSuffix = (r: { index: number; run: string }) => {
    const before = up.slice(0, r.index).replace(/[-'’`]$/, "");
    return isDigit(before[before.length - 1]) && r.index + r.run.length === up.length && r.run.length <= 4;
  };
  const digitAdj = (r: { index: number; run: string }) => isDigit(up[r.index - 1]) || isDigit(up[r.index + r.run.length]);
  // Model kodu gibi duran kelime (bir parçasında harf+rakam bitişik: "DS-2CD1663G2-LIZSU", "PIN-200/5P"):
  // kısa (≤5 harf) öbekleri de kod sayılır; yaygın kısa Türkçe kelimeler hariç ("RO-RK05-SARI").
  const codeLike = /\p{L}\d|\d\p{L}/u.test(up);
  const codeRun = (r: { index: number; run: string }) => codeLike && r.run.length <= 5 && !SHORT_TURKISH.has(asciiUpper(r.run));
  const decided = runs.map((r) => r.run.includes("I") ? decideRun(r.run, (digitAdj(r) || codeRun(r)) && !tokenTurkish && !isSuffix(r)) : []);
  // Tutarlılık: bir öbekte "i" çıkan kelimenin TÜM düz I'ları "i" ("TITANIUM" → "Titanium", "Tıtanium" değil).
  // Tireli kelimede yabancı ipucu kısa (≤3 harf) komşu öbeğe de geçer ("MI-TEINTES", "WI-FI", "HI-TEC");
  // uzun öbeğe geçmez ("TARAYICI-FOT.-FAX" Türkçe kalır).
  const anyForeign = !tokenTurkish && runs.some((r, i) => !isSuffix(r) && !TURKISH_WORDS.has(asciiUpper(r.run))
    && (decided[i].includes("i") || FOREIGN_MARKERS.test(r.run) || FOREIGN_WORDS.has(asciiUpper(r.run))));
  runs.forEach((r, i) => {
    if (!r.run.includes("I")) return;
    if (r.index > 0 && /^I{2,3}$/.test(r.run)) { for (let k = 0; k < r.run.length; k++) lowerChars[r.index + k] = "I"; return; } // "UHS-II" → Roma rakamı
    const own = decided[i].includes("i") && !TR_LETTERS.test(r.run);
    const all = own || (anyForeign && r.run.length <= 3 && !isSuffix(r) && !TR_LETTERS.test(r.run) && !TURKISH_WORDS.has(asciiUpper(r.run)));
    let n = 0;
    for (let k = 0; k < r.run.length; k++) if (r.run[k] === "I") { const d = decided[i][n++]; lowerChars[r.index + k] = all ? "i" : d; }
  });
  return up[0] + lowerChars.slice(1).join("");
}

/** "Baş Harfleri Büyüt (TR)" dönüşümü. */
export function capitalizeWordsTR(value: string): string {
  return value.split(/\s+/).map((w) => (w ? titleWordTR(w) : w)).join(" ");
}

/** i/ı ve büyük/küçük farkını yok sayan karşılaştırma anahtarı. */
export const foldTR = (s: string) => trLower(trUpper(s)).replace(/ı/g, "i");

/** Ad kelimesindeki ı/i harflerini ŞABLON kelimenin (marka/onaylı düzeltme) harfleriyle hizalar; büyük/küçük korunur. */
function alignWord(word: string, template: string): string {
  if (word.length !== template.length) return word;
  const t = [...template.toLocaleLowerCase("tr")];
  const w = [...word];
  if (t.length !== w.length) return word;
  let changed = false;
  const allCaps = word === word.toLocaleUpperCase("tr") || word === word.toUpperCase();
  for (let k = 0; k < w.length; k++) {
    if (w[k] === "ı" && t[k] === "i") { w[k] = "i"; changed = true; }
    else if (w[k] === "i" && t[k] === "ı") { w[k] = "ı"; changed = true; }
    // Baş harf: "Içın" + şablon "için" → "İçin" (tümü büyük harf kelimeye dokunma: "PILOT" kalır).
    else if (!allCaps && w[k] === "I" && t[k] === "i") { w[k] = "İ"; changed = true; }
  }
  return changed ? w.join("") : word;
}

const WORD_RE = /\p{L}+/gu;

/**
 * Adın içinde markayla aynı (i/ı farkı hariç) geçen kelimeleri markanın yazımına çeker
 * ("Scrıkss Dolma Kalem" + marka "Scrikss" → "Scrikss Dolma Kalem"). Marka tümü büyük harfse
 * (ör. "SCRIKSS") yazımı belirsizdir → dokunmaz.
 */
export function alignNameToBrand(name: string, brand: string | null | undefined): string {
  const b = (brand ?? "").trim();
  if (!name || !b || b === trUpper(b) || !/[ıi]/.test(name)) return name;
  const words = new Map<string, string>();
  for (const bw of b.match(WORD_RE) ?? []) if (/[ıi]/.test(bw)) words.set(foldTR(bw), bw);
  if (!words.size) return name;
  return name.replace(WORD_RE, (w) => {
    const t = words.get(foldTR(w));
    return t ? alignWord(w, t) : w;
  });
}

/**
 * Kullanıcının onayladığı kelime düzeltmelerini uygular (anahtar = hatalı kelimenin küçük harfi,
 * değer = doğru kelimenin küçük harfi; ör. { "pılot": "pilot" }). Yalnız ı↔i harfleri değişir.
 */
export function applyNameWordFixes(name: string, fixes: Record<string, string> | null | undefined): string {
  if (!name || !fixes) return name;
  const keys = Object.keys(fixes);
  if (!keys.length) return name;
  return name.replace(WORD_RE, (w) => {
    const to = fixes[w.toLocaleLowerCase("tr")];
    return to ? alignWord(w, to) : w;
  });
}

/**
 * Mevcut (zaten küçültülmüş) bir ad kelimesi için öneri: "Scrıkss" → "Scrikss". Kelimede "ı" yoksa
 * ya da kural Türkçe derse null. Yalnız ı → i dönüşümü önerilir (kaynakta "İ" olan harfler doğrudur).
 */
export function suggestIFix(word: string): string | null {
  if (!word.includes("ı")) return null;
  const fixed = titleWordTR(word);
  // titleWordTR ilk harfi büyütür; asıl kelimenin büyük/küçük düzenini koru, yalnız ı→i al.
  const w = [...word], f = [...fixed.toLocaleLowerCase("tr")];
  if (w.length !== f.length) return null;
  let changed = false;
  for (let k = 0; k < w.length; k++) if (w[k] === "ı" && f[k] === "i") { w[k] = "i"; changed = true; }
  return changed ? w.join("") : null;
}
