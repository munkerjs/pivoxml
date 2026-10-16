// Düz HTTP çekim + User-Agent ön ayarları (headless'sız) — Next sunucu kodu da import eder (playwright'a dokunmaz).
import { safeFetch } from "../safeFetch";

const UA: Record<string, string> = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
};
export function userAgentFor(preset: string, custom: string | null | undefined): string {
  if (preset === "custom" && custom) return custom;
  return UA[preset] ?? UA.chrome;
}

/** HTTP GET → HTML. UA header, 15sn timeout. */
export async function fetchHtml(url: string, ua: string): Promise<{ ok: boolean; html?: string; error?: string }> {
  try {
    const res = await safeFetch(url, { headers: { "User-Agent": ua, "Accept": "text/html" }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, html: await res.text() };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
