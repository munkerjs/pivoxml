// Kaynak: AI-Video-Factory packages/media-gateway/src/providers/spoken.ts (MIT, munkerjs/AI-Video-Factory) — değiştirilmeden alındı.
/*
 * Yerel ses motoruna giden metin (seslendirilen hâl; altyazı ve senaryo değişmez). VoxCPM2 Türkçe rakam, tırnak, kesme
 * işareti ve "||" durak işareti görürse okumayı reddeder ("okunamayan işaret"); senaryo bunları doğal olarak içerir
 * ("1990'larda", "%30", "Türkiye'nin"). Sayılar o dilde yazıya çevrilir (Türkçe, İngilizce), işaretler atılır.
 * Başka dillerde rakamlar İngilizce okunur (motor rakamı hiçbir dilde okumaz; yanlış dil sessizlikten iyidir).
 */

const TR_ONES = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const TR_TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
const TR_SCALES = ["", "bin", "milyon", "milyar", "trilyon", "katrilyon"];
const TR_MONTHS = ["", "ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];

function trBelowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts = [h === 0 ? "" : h === 1 ? "yüz" : `${TR_ONES[h]} yüz`, TR_TENS[Math.floor(rest / 10)]!, TR_ONES[rest % 10]!];
  return parts.filter(Boolean).join(" ");
}

/** Türkçe sayı ("1990" → "bin dokuz yüz doksan"). "bir bin" denmez. */
export function turkishNumber(digits: string): string {
  const s = digits.replace(/^0+(?=\d)/, "");
  if (/^0+$/.test(s)) return "sıfır";
  // Ölçek tablosunu aşan uzun rakam dizisi (seri no, telefon) rakam rakam okunur.
  if (s.length > TR_SCALES.length * 3) return [...s].map((d) => (d === "0" ? "sıfır" : TR_ONES[Number(d)])).join(" ");
  const groups: number[] = [];
  for (let i = s.length; i > 0; i -= 3) groups.unshift(Number(s.slice(Math.max(0, i - 3), i)));
  const words: string[] = [];
  groups.forEach((g, i) => {
    const scale = TR_SCALES[groups.length - 1 - i]!;
    if (g === 0) return;
    if (scale === "bin" && g === 1) words.push("bin");
    else words.push([trBelowThousand(g), scale].filter(Boolean).join(" "));
  });
  return words.join(" ");
}

/** Türkçe sıra sayısı ekini son kelimeye ünlü uyumuyla ekler ("on dokuz" → "on dokuzuncu"). */
export function turkishOrdinal(cardinal: string): string {
  const words = cardinal.split(" ");
  const last = words.pop()!;
  const special: Record<string, string> = { üç: "üçüncü", dört: "dördüncü" };
  let ord = special[last];
  if (!ord) {
    const vowels = last.match(/[aeıioöuü]/g)!;
    const v = vowels.at(-1)!;
    const suffix = "aı".includes(v) ? "ıncı" : "ei".includes(v) ? "inci" : "ou".includes(v) ? "uncu" : "üncü";
    // Ünlüyle biten kelimede ekin ilk ünlüsü düşer: "altı" → "altıncı", "iki" → "ikinci".
    ord = /[aeıioöuü]$/.test(last) ? `${last}${suffix.slice(1)}` : `${last}${suffix}`;
  }
  return [...words, ord].join(" ");
}

/** Sayı kelimesine kesme işaretli ek: "dört" ünlüyle başlayan ekte yumuşar ("dört'ün" → "dördün"). */
const joinSuffix = (word: string, suffix: string) => (/dört$/.test(word) && /^[aeıioöuü]/i.test(suffix) ? `${word.slice(0, -1)}d${suffix}` : `${word}${suffix}`);

const EN_ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const EN_SCALES = ["", "thousand", "million", "billion", "trillion", "quadrillion"];

function enBelowHundred(n: number): string {
  if (n < 20) return EN_ONES[n]!;
  return [EN_TENS[Math.floor(n / 10)]!, EN_ONES[n % 10]!].filter(Boolean).join("-");
}

function enBelowThousand(n: number): string {
  const h = Math.floor(n / 100);
  return [h ? `${EN_ONES[h]} hundred` : "", enBelowHundred(n % 100)].filter(Boolean).join(" ");
}

/**
 * İngilizce sayı; `year` iken 1100–1999 ve 2010–2099 arası dört basamak yıl gibi okunur ("1990" → "nineteen ninety").
 * Binlik virgülden gelen sayı yıl değildir ("1,234" → "one thousand two hundred thirty-four").
 */
export function englishNumber(digits: string, year = true): string {
  const s = digits.replace(/^0+(?=\d)/, "");
  if (/^0+$/.test(s)) return "zero";
  if (s.length > EN_SCALES.length * 3) return [...s].map((d) => (d === "0" ? "zero" : EN_ONES[Number(d)])).join(" ");
  const n = Number(s);
  if (year && s.length === 4 && ((n >= 1100 && n < 2000) || (n >= 2010 && n < 2100)) && n % 100 !== 0) {
    const tail = n % 100;
    return `${enBelowHundred(Math.floor(n / 100))} ${tail < 10 ? `oh ${EN_ONES[tail]}` : enBelowHundred(tail)}`;
  }
  const groups: number[] = [];
  for (let i = s.length; i > 0; i -= 3) groups.unshift(Number(s.slice(Math.max(0, i - 3), i)));
  return groups
    .map((g, i) => (g === 0 ? "" : [enBelowThousand(g), EN_SCALES[groups.length - 1 - i]!].filter(Boolean).join(" ")))
    .filter(Boolean)
    .join(" ");
}

/** İngilizce sıra sayısı: son kelime ("twenty-one" → "twenty-first", "nineteen" → "nineteenth"). */
export function englishOrdinal(cardinal: string): string {
  const irregular: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
  return cardinal.replace(/([a-z]+)$/, (w) => irregular[w] ?? (w.endsWith("y") ? `${w.slice(0, -1)}ieth` : `${w}th`));
}

/** Rakam rakam (ondalık kısım): "05" → "sıfır beş" / "zero five". */
const digitByDigit = (digits: string, num: (d: string) => string) => [...digits].map((d) => num(d)).join(" ");

const ALL_QUOTES = /["“”„«»‘’‚‹›`´']/g;
const DOUBLE_QUOTES = /["“”„«»‹›`´]/g;
const TR_LETTER = "a-zçğıöşü";

/**
 * Metni motorun okuyabileceği hâle getirir. Türkçe: tarih ("12.5.2020"), saat ("14:30"), eksi ("-5"), yüzde önde
 * ("%30"), sıra sayısı ("19. yüzyıl", "1. Dünya Savaşı"), binlik nokta ("1.000"), ondalık virgül ya da nokta,
 * kesme işaretli ek ("1990'larda", "4'ün" → "dördün"). Diğer diller: binlik virgül, ondalık nokta, yüzde sonda, sıra
 * eki ("1st"), çoğul ("1980s"). Kalan rakamlar da yazıya döner; çıktıda rakam ve tırnak kalmaz.
 */
export function spokenText(text: string, lang: string | undefined): string {
  const tr = (lang ?? "tr").toLowerCase().startsWith("tr");
  // Tam genişlik ve benzeri rakamlar ASCII'ye (motor her Unicode rakamını reddeder).
  let s = text.normalize("NFKC").replace(/\|\|/g, " ");
  if (tr) {
    const num = turkishNumber;
    s = s.replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g, (m, d: string, mo: string, y: string) => (Number(mo) >= 1 && Number(mo) <= 12 ? `${num(d)} ${TR_MONTHS[Number(mo)]} ${num(y)}` : m));
    s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_m, h: string, mi: string) => (mi === "00" ? num(h) : `${num(h)} ${num(mi)}`));
    s = s.replace(/(^|[\s(])-(\d)/g, (_m, pre: string, d: string) => `${pre}eksi ${d}`);
    s = s.replace(/%\s?(\d+(?:[.,]\d+)?)/g, (_m, n: string) => `yüzde ${n}`);
    // Sıra sayısı: rakam + nokta + kelime ("19. yüzyıl"); büyük harfle başlayan kelimede yalnız 1–2 basamak ("1. Dünya
    // Savaşı", "3. Selim"); cümle sonundaki yıl ("1990. Sonra") sıra sayısı değil.
    s = s.replace(new RegExp(`\\b(\\d{1,4})\\.(?=\\s+[${TR_LETTER}])|\\b(\\d{1,2})\\.(?=\\s+[A-ZÇĞİÖŞÜ])`, "g"), (_m, a: string | undefined, b: string | undefined) => turkishOrdinal(num((a ?? b)!)));
    s = s.replace(/\b(\d{1,3}(?:\.\d{3})+)(?![\d,])/g, (m) => m.replaceAll(".", ""));
    // Noktalı zincir (tarih sayılmayan, sürüm, kod: "1.13.2020", "3.2.1") grup grup okunur.
    s = s.replace(/\b\d+(?:\.\d+){2,}\b/g, (m) => m.split(".").map((g) => num(g)).join(" "));
    s = s.replace(/\b(\d+)[,.](\d+)\b/g, (_m, a: string, b: string) => `${num(a)} virgül ${digitByDigit(b, num)}`);
    s = s.replace(/\d+/g, (n) => num(n));
    // Kesme işaretli ek sayı kelimesine bitişik okunur ("üç'te" → "üçte", "dört'ün" → "dördün").
    s = s.replace(new RegExp(`([${TR_LETTER}]+)['’]([${TR_LETTER}]+)`, "gi"), (_m, w: string, suf: string) => joinSuffix(w, suf));
    s = s.replace(ALL_QUOTES, "");
  } else {
    s = s.replace(/(^|[\s(])-(\d)/g, (_m, pre: string, d: string) => `${pre}minus ${d}`);
    s = s.replace(/(\d+(?:\.\d+)?)\s?%/g, (_m, n: string) => `${n} percent`);
    s = s.replace(/\b(\d{1,3}(?:,\d{3})+)(?!\d)/g, (m) => englishNumber(m.replaceAll(",", ""), false));
    s = s.replace(/\b(\d+)[.,](\d+)\b/g, (_m, a: string, b: string) => `${englishNumber(a, false)} point ${digitByDigit(b, (d) => englishNumber(d))}`);
    s = s.replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_m, n: string) => englishOrdinal(englishNumber(n, false)));
    // Onlu yıl çoğulu: "1980s" → "nineteen eighties", "90s" → "nineties".
    s = s.replace(/\b(\d+)['’]?s\b/g, (_m, n: string) => englishNumber(n).replace(/([a-z]+)$/, (w) => (w.endsWith("y") ? `${w.slice(0, -1)}ies` : `${w}s`)));
    s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_m, h: string, mi: string) => `${englishNumber(h)} ${mi === "00" ? "o'clock" : englishNumber(mi)}`);
    s = s.replace(/\d+/g, (n) => englishNumber(n));
    s = s.replace(DOUBLE_QUOTES, "");
  }
  return s.replace(/[^\S\n]{2,}/g, " ").trim();
}
