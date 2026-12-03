// serper.dev Google arama sonuçları — SAF yardımcılar (istemci de import edebilir; ağ/DB yok).
// Kural: rakip başlık/açıklamaları AI'a yalnız ÖRÜNTÜ bağlamı olarak gider (kopyalama yok, rakip marka/iddia yok).

export interface SerpOrganic { position: number; title: string; snippet: string; link: string; domain: string }
export interface SerpSnapshot {
  query: string;
  organic: SerpOrganic[];
  questions: string[];
  related: string[];
}

const str = (v: unknown, max = 400) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

/** Önbellek anahtarı: Türkçe küçük harf, boşluklar tek, en çok 200 karakter. */
export function serpQueryKey(q: string): string {
  return q.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim().slice(0, 200);
}

/** serper.dev /search yanıtını (organic / peopleAlsoAsk / relatedSearches) sade biçime çevirir. */
export function parseSerperResponse(query: string, json: unknown): SerpSnapshot {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const organic = arr(j.organic)
    .map((o, i) => ({
      position: Number.isFinite(Number(o.position)) ? Number(o.position) : i + 1,
      title: str(o.title, 200),
      snippet: str(o.snippet, 400),
      link: str(o.link, 600),
      domain: hostOf(str(o.link, 600)),
    }))
    .filter((o) => o.title && o.domain)
    .slice(0, 10);
  const questions = arr(j.peopleAlsoAsk).map((p) => str(p.question, 200)).filter(Boolean).slice(0, 8);
  const related = arr(j.relatedSearches).map((r) => str(r.query, 120)).filter(Boolean).slice(0, 10);
  return { query, organic, questions, related };
}

const STOP = new Set(["ve", "ile", "için", "the", "for", "and", "adet", "li", "lı", "lu", "lü"]);
const tokens = (s: string) =>
  s.toLocaleLowerCase("tr-TR").split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3 && !STOP.has(t));

/**
 * Ürün için aranacak kelime: (1) elle verilen odak kelime, (2) Search Console'da en çok gösterilen ve ürünle
 * ortak kelimesi olan arama, (3) ürün adının ilk 8 kelimesi (parantez içi ve stok kodu benzeri parçalar atılır).
 */
export function pickProductKeyword(p: { name: string; brand?: string | null; focus?: string | null; searchQueries?: { q: string; i: number }[] | null }): string | null {
  const focus = (p.focus ?? "").trim();
  if (focus) return focus.slice(0, 200);
  const own = new Set([...tokens(p.name), ...tokens(p.brand ?? "")]);
  const gsc = [...(p.searchQueries ?? [])]
    .filter((q) => q && typeof q.q === "string" && q.q.trim().length >= 3)
    .sort((a, b) => (b.i ?? 0) - (a.i ?? 0))
    .find((q) => tokens(q.q).some((t) => own.has(t)));
  if (gsc) return gsc.q.trim().slice(0, 200);
  const words = p.name
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^[A-Z0-9-]{8,}$/.test(w) && !/^\d{8,}$/.test(w))
    .slice(0, 8)
    .join(" ")
    .trim();
  return words.length >= 3 ? words : null;
}

function median(ns: number[]): number | null {
  if (!ns.length) return null;
  const s = [...ns].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** AI istemine giden özet: kendi sitelerimiz ayrılır (bizim sıramız ayrıca verilir). */
export function serpPromptContext(snap: SerpSnapshot, ownHosts: string[]) {
  const own = new Set(ownHosts.map((h) => h.toLowerCase().replace(/^www\./, "")).filter(Boolean));
  const isOwn = (d: string) => [...own].some((h) => d === h || d.endsWith(`.${h}`));
  const competitors = snap.organic.filter((o) => !isOwn(o.domain));
  const ours = snap.organic.find((o) => isOwn(o.domain));
  return {
    query: snap.query,
    ourPosition: ours ? ours.position : null,
    competitors: competitors.map((o) => ({ position: o.position, domain: o.domain, title: o.title, snippet: o.snippet })),
    titleLengthMedian: median(competitors.map((o) => o.title.length)),
    snippetLengthMedian: median(competitors.map((o) => o.snippet.length).filter((n) => n > 0)),
    questions: snap.questions,
    relatedSearches: snap.related,
  };
}
export type SerpPromptContext = ReturnType<typeof serpPromptContext>;
