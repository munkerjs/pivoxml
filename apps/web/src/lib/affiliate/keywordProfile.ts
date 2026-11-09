// Anahtar Kelime Planlayıcı profili — SAF (istemci de import eder). Profil boş alanda filtre uygulamaz; değeri bilinmeyen kelime dolu aralığı SAĞLAMAZ.
export interface KeywordRange { min: number | null; max: number | null }
export type KeywordCompetition = "LOW" | "MEDIUM" | "HIGH";
export const KEYWORD_RANGES = ["volume", "competitionIndex", "change3m", "changeYoy", "lowBid", "highBid", "avgCpc", "words"] as const;
export type KeywordRangeKey = (typeof KEYWORD_RANGES)[number];
export interface KeywordProfile extends Record<KeywordRangeKey, KeywordRange> {
  competition: KeywordCompetition[];
  include: string;
  exclude: string;
}
/** Planlayıcı sütunları. Değişimler yüzde, teklifler Google Ads hesabının para biriminde. */
export interface KeywordMetrics {
  avgMonthlySearches: number | null; competition: string | null; competitionIndex: number | null;
  change3m: number | null; changeYoy: number | null; lowBid: number | null; highBid: number | null; avgCpc: number | null;
}

const COMP: KeywordCompetition[] = ["LOW", "MEDIUM", "HIGH"];
const empty = (): KeywordRange => ({ min: null, max: null });
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(-1_000_000, Math.min(1e12, n)) : null;
};
const terms = (s: string) => s.split(/[,\n]/).map((x) => x.trim().toLocaleLowerCase("en")).filter(Boolean);

export function normalizeKeywordProfile(raw: unknown): KeywordProfile {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {
    competition: Array.isArray(r.competition) ? COMP.filter((c) => (r.competition as unknown[]).includes(c)) : [],
    include: String(r.include ?? "").slice(0, 500), exclude: String(r.exclude ?? "").slice(0, 500),
  } as KeywordProfile;
  for (const k of KEYWORD_RANGES) {
    const x = (r[k] && typeof r[k] === "object" ? r[k] : {}) as Record<string, unknown>;
    out[k] = { ...empty(), min: num(x.min), max: num(x.max) };
  }
  return out;
}

/** Profil değişince kelimeler yeniden çekilir; boş profil = "". */
export function profileSignature(p: KeywordProfile): string {
  const blank = !p.competition.length && !p.include.trim() && !p.exclude.trim() && KEYWORD_RANGES.every((k) => p[k].min == null && p[k].max == null);
  return blank ? "" : JSON.stringify(p);
}

const inRange = (v: number | null, r: KeywordRange) => (r.min == null && r.max == null) || (v != null && (r.min == null || v >= r.min) && (r.max == null || v <= r.max));

export function matchesKeywordProfile(k: KeywordMetrics & { text: string }, p: KeywordProfile): boolean {
  const text = k.text.toLocaleLowerCase("en");
  const inc = terms(p.include), exc = terms(p.exclude);
  if (inc.length && !inc.some((t) => text.includes(t))) return false;
  if (exc.some((t) => text.includes(t))) return false;
  if (p.competition.length && !p.competition.includes(k.competition as KeywordCompetition)) return false;
  return inRange(k.avgMonthlySearches, p.volume) && inRange(k.competitionIndex, p.competitionIndex) && inRange(k.change3m, p.change3m) && inRange(k.changeYoy, p.changeYoy)
    && inRange(k.lowBid, p.lowBid) && inRange(k.highBid, p.highBid) && inRange(k.avgCpc, p.avgCpc) && inRange(k.text.trim().split(/\s+/).length, p.words);
}

export const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
const pct = (cur: number, base: number | undefined) => (base == null || base <= 0 ? null : Math.round(((cur - base) / base) * 100));

/** Planlayıcı değişim sütunları: son ayın 2 ay öncesine (üç aylık pencere) ve geçen yılın aynı ayına göre yüzde değişim. */
export function volumeChanges(volumes: { year: number | string; month: string; monthlySearches?: number | string }[] | undefined): { change3m: number | null; changeYoy: number | null } {
  const rows = (volumes ?? []).map((v) => ({ at: Number(v.year) * 12 + MONTHS.indexOf(v.month), n: Number(v.monthlySearches) }))
    .filter((x) => Number.isFinite(x.at) && Number.isFinite(x.n)).sort((a, b) => a.at - b.at);
  const last = rows[rows.length - 1];
  if (!last) return { change3m: null, changeYoy: null };
  const at = (m: number) => rows.find((x) => x.at === last.at - m)?.n;
  return { change3m: pct(last.n, at(2)), changeYoy: pct(last.n, at(12)) };
}

/** Yıllık değişim için 13 ay gerekir: Planlayıcı son ayı henüz yayınlamamışsa da yetsin diye 15 aylık pencere istenir. */
export function historicalRange(now: Date) {
  const end = now.getUTCFullYear() * 12 + now.getUTCMonth() - 1;
  const part = (x: number) => ({ year: Math.floor(x / 12), month: MONTHS[x % 12] });
  return { start: part(end - 14), end: part(end) };
}
