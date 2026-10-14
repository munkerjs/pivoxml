// Feed okuyucusu sınıflandırma (saf; istemci de etiketler için import eder): user-agent → bot anahtarı.
export const FEED_BOTS: readonly { key: string; label: string; re: RegExp }[] = [
  { key: "google_merchant", label: "Google Merchant Center", re: /Google-?(Merchant|Shopping)|Storebot-Google|FeedFetcher-Google|GoogleProducer/i },
  { key: "googlebot", label: "Googlebot", re: /Googlebot|AdsBot-Google|Google-InspectionTool|GoogleOther|Google-Extended/i },
  { key: "google_other", label: "Google (diğer)", re: /google/i },
  { key: "meta", label: "Meta (Facebook/Instagram)", re: /facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher|Facebot|facebook/i },
  { key: "akakce", label: "Akakçe", re: /akakce|akakçe/i },
  { key: "cimri", label: "Cimri", re: /cimri/i },
  { key: "epey", label: "Epey", re: /epey/i },
  { key: "bing", label: "Bing / Microsoft", re: /bingbot|BingPreview|msnbot|adidxbot|MicrosoftPreview/i },
  { key: "yandex", label: "Yandex", re: /yandex/i },
  { key: "seo", label: "SEO tarayıcıları (Ahrefs/Semrush…)", re: /AhrefsBot|SemrushBot|MJ12bot|DotBot|Screaming Frog|SiteAuditBot|DataForSeoBot/i },
  { key: "ai", label: "AI tarayıcıları (GPTBot/Claude…)", re: /GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|anthropic|PerplexityBot|Perplexity-User|CCBot|Bytespider|Amazonbot|Applebot/i },
  { key: "script", label: "Betik / Araç (curl, python…)", re: /^(curl|wget|python|python-requests|go-http-client|java|okhttp|node-fetch|axios|undici|php|guzzle|libwww|httpie|postman)|PostmanRuntime|Apache-HttpClient/i },
  { key: "bot_other", label: "Diğer botlar", re: /bot|crawler|spider|crawl|fetch|scraper|monitor|preview|feed/i },
  { key: "browser", label: "Tarayıcı (insan)", re: /Mozilla\/5\.0.*(Chrome|Safari|Firefox|Edg)\//i },
];
/** User-agent → bot anahtarı (sıra önemli: özelden genele). Boş UA = "unknown". */
export function classifyAgent(ua: string | null | undefined): string {
  const s = (ua ?? "").trim();
  if (!s) return "unknown";
  return FEED_BOTS.find((b) => b.re.test(s))?.key ?? "other";
}
export function botLabel(key: string): string {
  if (key === "unknown") return "User-agent yok";
  if (key === "other") return "Diğer";
  return FEED_BOTS.find((b) => b.key === key)?.label ?? key;
}
