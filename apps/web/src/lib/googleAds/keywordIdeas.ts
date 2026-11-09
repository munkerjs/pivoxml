// Google Ads Anahtar Kelime Planlayıcı (yalnız okuma): GenerateKeywordIdeas, REST v26. Göreli import (worker).
// Geliştirici anahtarı doluysa başlıkta gönderilir; Planlayıcı erişimi hesabın API erişim düzeyine bağlıdır (deneme düzeyi kapalı).
import type { GoogleAdsConfig } from "@velocity/db";
import { historicalRange, volumeChanges, type KeywordMetrics } from "../affiliate/keywordProfile";

type IdeaMetrics = {
  avgMonthlySearches?: string; competition?: string; competitionIndex?: string; lowTopOfPageBidMicros?: string; highTopOfPageBidMicros?: string; averageCpcMicros?: string;
  monthlySearchVolumes?: { year: string; month: string; monthlySearches?: string }[];
};
const numOf = (v: string | undefined) => (v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const money = (v: string | undefined) => { const n = numOf(v); return n == null ? null : Math.round(n / 10_000) / 100; };

const API = "https://googleads.googleapis.com/v26";
export const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
export const GOOGLE_OAUTH_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_OAUTH_TOKEN = "https://oauth2.googleapis.com/token";

export type KeywordIdea = { text: string } & KeywordMetrics;
const MAX_PAGES = 3;

/** Amazon pazarı → Google hedef ülke + dil kimliği. */
const TARGETS: Record<string, { geo: number; language: number }> = {
  "amazon.com": { geo: 2840, language: 1000 }, "amazon.ca": { geo: 2124, language: 1000 }, "amazon.co.uk": { geo: 2826, language: 1000 }, "amazon.com.au": { geo: 2036, language: 1000 },
  "amazon.in": { geo: 2356, language: 1000 }, "amazon.sg": { geo: 2702, language: 1000 }, "amazon.ae": { geo: 2784, language: 1000 }, "amazon.com.tr": { geo: 2792, language: 1037 },
  "amazon.de": { geo: 2276, language: 1001 }, "amazon.fr": { geo: 2250, language: 1002 }, "amazon.es": { geo: 2724, language: 1003 }, "amazon.com.mx": { geo: 2484, language: 1003 },
  "amazon.it": { geo: 2380, language: 1004 }, "amazon.nl": { geo: 2528, language: 1010 }, "amazon.pl": { geo: 2616, language: 1030 }, "amazon.se": { geo: 2752, language: 1015 },
  "amazon.com.br": { geo: 2076, language: 1014 }, "amazon.co.jp": { geo: 2392, language: 1005 }, "amazon.sa": { geo: 2682, language: 1019 },
};
export const marketTargets = (marketplace: string) => TARGETS[marketplace] ?? TARGETS["amazon.com"];

function googleError(status: number, body: string): string {
  try {
    const m = (JSON.parse(body) as { error?: { message?: string; error_description?: string }; error_description?: string });
    return `Google yanıtı (${status}): ${m.error?.message ?? m.error_description ?? "bilinmeyen hata"}`.slice(0, 400);
  } catch { return `Google yanıtı (${status}).`; }
}

async function accessToken(cfg: GoogleAdsConfig): Promise<string> {
  const res = await fetch(GOOGLE_OAUTH_TOKEN, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(30_000),
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: cfg.refreshToken, grant_type: "refresh_token" }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(googleError(res.status, text));
  return (JSON.parse(text) as { access_token: string }).access_token;
}

export async function generateKeywordIdeas(cfg: GoogleAdsConfig, seeds: string[], marketplace: string): Promise<KeywordIdea[]> {
  const t = marketTargets(marketplace);
  const customer = cfg.customerId.replace(/\D/g, "");
  const login = cfg.loginCustomerId?.replace(/\D/g, "");
  const token = await accessToken(cfg);
  const out: KeywordIdea[] = [];
  let pageToken = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetch(`${API}/customers/${customer}:generateKeywordIdeas`, {
      method: "POST", signal: AbortSignal.timeout(60_000),
      headers: {
        Authorization: `Bearer ${token}`, "Content-Type": "application/json",
        ...(cfg.developerToken ? { "developer-token": cfg.developerToken } : {}), ...(login ? { "login-customer-id": login } : {}),
      },
      body: JSON.stringify({
        language: `languageConstants/${t.language}`, geoTargetConstants: [`geoTargetConstants/${t.geo}`], keywordPlanNetwork: "GOOGLE_SEARCH",
        keywordSeed: { keywords: seeds.slice(0, 20) }, pageSize: 1000, ...(pageToken ? { pageToken } : {}),
        historicalMetricsOptions: { yearMonthRange: historicalRange(new Date()), includeAverageCpc: true },
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(googleError(res.status, text));
    const j = JSON.parse(text) as { results?: { text?: string; keywordIdeaMetrics?: IdeaMetrics }[]; nextPageToken?: string };
    for (const r of j.results ?? []) {
      if (!r.text) continue;
      const m = r.keywordIdeaMetrics ?? {};
      out.push({
        text: r.text, avgMonthlySearches: numOf(m.avgMonthlySearches), competition: m.competition ?? null, competitionIndex: numOf(m.competitionIndex),
        ...volumeChanges(m.monthlySearchVolumes), lowBid: money(m.lowTopOfPageBidMicros), highBid: money(m.highTopOfPageBidMicros), avgCpc: money(m.averageCpcMicros),
      });
    }
    if (!j.nextPageToken) break;
    pageToken = j.nextPageToken;
  }
  return out;
}
