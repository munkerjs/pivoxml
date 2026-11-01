// AI Mağaza Kurucu (Pivomart) — Google Merchant riskli ifadelerinin OTOMATİK düzeltilmesi (SAF). Plan/içerik nesnesindeki
// metinler taranır; riskli olanlar AI'a bağlamıyla yeniden yazdırılır (istem burada), kalanlar kuralla (stripClaims) temizlenir.
import { stripClaims, textClaims } from "../merchantFacts";

export type Path = (string | number)[];
export interface Risky { path: Path; text: string; why: string[] }

/** Metin olmayan / kimlik taşıyan alanlar taranmaz. */
const SKIP = new Set(["ref", "key", "slug", "url", "icon", "type", "term", "ids", "c", "v", "id", "preset", "kind", "header", "card", "archive", "footer", "orderby", "focus", "theme", "imagePrompt", "_imagePrompt", "colors"]);

export function collectRisky(root: unknown, handlingDays?: number, path: Path = []): Risky[] {
  if (typeof root === "string") {
    const w = textClaims("", root.replace(/<[^>]+>/g, " "), handlingDays);
    return w.length ? [{ path, text: root, why: [...new Set(w.map((x) => x.why))] }] : [];
  }
  if (Array.isArray(root)) return root.flatMap((x, i) => collectRisky(x, handlingDays, [...path, i]));
  if (root && typeof root === "object") return Object.entries(root as Record<string, unknown>).flatMap(([k, v]) => (SKIP.has(k) ? [] : collectRisky(v, handlingDays, [...path, k])));
  return [];
}

export function setAt<T>(root: T, path: Path, value: unknown): T {
  if (!path.length) return value as T;
  let o = root as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) o = o[k] as Record<string | number, unknown>;
  o[path[path.length - 1]] = value;
  return root;
}

export function buildFixPrompt(items: Risky[], ctx: { storeName: string; niche: string }): { system: string; user: string } {
  const system = `Sen Google Merchant politikalarını bilen bir e-ticaret editörüsün. "${ctx.storeName}" (${ctx.niche}) mağazasının aşağıdaki metinleri "yanlış beyan / doğrulanamayan iddia" riski taşıyor.
Her metni AYNI dilde, aynı uzunluk ve tonda, anlamı koruyarak yeniden yaz; yalnız riskli ifadeyi çıkar ya da doğrulanabilir bir ifadeyle değiştir.
Yasak: "en ucuz", "%100", "orijinal", "garanti", "7/24", "aynı gün kargo", "24/48 saatte teslim", "koşulsuz iade", "resmi/yetkili satıcı", sahte aciliyet, uydurma sayı/indirim, sağlık iddiası.
HTML etiketleri ve {yer_tutucu} ifadeleri aynen kalsın. Yalnız JSON: {"fixes":[{"i":0,"text":"…"}]}`;
  const user = items.map((it, i) => `${i}) [${it.why.join("; ")}] ${it.text}`).join("\n");
  return { system, user };
}

export function parseFixes(raw: string, n: number): Map<number, string> {
  const out = new Map<number, string>();
  const s = String(raw ?? "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return out;
  try {
    const j = JSON.parse(s.slice(a, b + 1)) as { fixes?: { i?: unknown; text?: unknown }[] };
    for (const f of j.fixes ?? []) {
      const i = Number(f.i);
      if (Number.isInteger(i) && i >= 0 && i < n && typeof f.text === "string" && f.text.trim()) out.set(i, f.text.trim());
    }
  } catch { /* boş */ }
  return out;
}

/**
 * Düzeltmeyi uygular: AI karşılığı varsa o (yine riskliyse kuralla temizlenir), yoksa kuralla. Nesne yerinde değişir.
 * Dönen: düzeltilen metin sayısı.
 */
export function applyFixes<T>(root: T, items: Risky[], fixes: Map<number, string>, handlingDays?: number): number {
  let n = 0;
  items.forEach((it, i) => {
    let t = fixes.get(i) ?? it.text;
    if (textClaims("", t.replace(/<[^>]+>/g, " "), handlingDays).length) t = stripClaims(t, handlingDays);
    if (t !== it.text) { setAt(root, it.path, t); n++; }
  });
  return n;
}
