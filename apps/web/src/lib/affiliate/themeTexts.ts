// Tema metinleri çevirisi (SAF; birim testli): PivoAffiliate'in İngilizce paketi (temanın sitede görünen tüm metinleri)
// tr/en dışındaki site dillerinde AI ile çevrilip temanın metin geçersiz kılmalarına (texts.<anahtar>, eklenti
// PUT /pivoaffiliate/settings) yazılır; yönetici sonra WordPress → Görünüm → PivoAffiliate → Metinler'den düzeltebilir.
// Kaynak tek: wordpress/pivoaffiliate/lang/en.php → build-pivoaffiliate.sh → themeTexts.en.generated.json.
import en from "./themeTexts.en.generated.json";

export const THEME_TEXTS_EN = en as Record<string, string>;
export const TEXT_CHUNK = 90;

/** Çeviri parçaları (anahtar sırası sabit → kurulum kaldığı yerden devam eder). */
export function textChunks(src: Record<string, string> = THEME_TEXTS_EN, size = TEXT_CHUNK): Record<string, string>[] {
  const keys = Object.keys(src).sort();
  const out: Record<string, string>[] = [];
  for (let i = 0; i < keys.length; i += size) out.push(Object.fromEntries(keys.slice(i, i + size).map((k) => [k, src[k]])));
  return out;
}

export function textPrompt(langName: string, chunk: Record<string, string>): { system: string; user: string } {
  return {
    system: `You translate short website UI strings from English into ${langName} for an online product review site. Keep every {placeholder} exactly as written (do not translate the word inside braces; {platform} is a store name such as Amazon or Etsy). Keep it short, natural and consistent; use the usual UI wording of ${langName} websites. Translate "Amazon Associate" disclosures with the official local wording. Output JSON only.`,
    user: `Translate the values (not the keys). Return a JSON object with exactly the same keys.\n${JSON.stringify(chunk)}`,
  };
}

const placeholders = (s: string) => (s.match(/\{[a-z_]+\}/g) ?? []).sort().join(",");

/** Yalnız kaynakta olan, boş olmayan, yer tutucuları aynı ve makul uzunluktaki çeviriler kabul edilir. */
export function validTranslations(src: Record<string, string>, out: unknown): Record<string, string> {
  if (!out || typeof out !== "object" || Array.isArray(out)) return {};
  const res: Record<string, string> = {};
  for (const [k, v] of Object.entries(out as Record<string, unknown>)) {
    const s = src[k];
    if (s === undefined || typeof v !== "string") continue;
    const t = v.trim();
    if (!t || placeholders(t) !== placeholders(s) || t.length > Math.max(40, s.length * 4) || /<script|javascript:/i.test(t)) continue;
    res[k] = t;
  }
  return res;
}
