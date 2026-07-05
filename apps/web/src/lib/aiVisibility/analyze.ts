// Saf: motor yanıtından marka anılması (mention) ve domain atfı (citation) çıkarır. DB/fetch bilmez.
export interface EngineResponse { text: string; citations: string[] }
export interface AnalysisResult { mentioned: boolean; cited: boolean; matchedCitations: string[] }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Alias metinde kelime-sınırlı (harf/rakam komşusu olmadan), case-insensitive geçiyor mu. */
export function textMentions(text: string, aliases: string[]): boolean {
  const t = text.toLocaleLowerCase("tr");
  return aliases.some((a) => {
    const al = a.trim().toLocaleLowerCase("tr");
    if (!al) return false;
    // \b Unicode-güvenli değil; komşu karakter harf/rakam DEĞİLSE eşleşme say.
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(al)}([^\\p{L}\\p{N}]|$)`, "u");
    return re.test(t);
  });
}

/** URL host'u domain'e eşit mi ya da subdomaini mi (www yok sayılır). */
export function hostMatches(url: string, domain: string): boolean {
  if (!domain) return false;
  try {
    const host = new URL(url).host.toLocaleLowerCase("en").replace(/^www\./, "");
    const d = domain.toLocaleLowerCase("en").replace(/^www\./, "");
    return host === d || host.endsWith("." + d);
  } catch { return false; }
}

export function analyzeResponse(res: EngineResponse, aliases: string[], domain: string): AnalysisResult {
  const mentioned = textMentions(res.text, aliases);
  const matchedCitations = (res.citations ?? []).filter((u) => hostMatches(u, domain));
  return { mentioned, cited: matchedCitations.length > 0, matchedCitations };
}
