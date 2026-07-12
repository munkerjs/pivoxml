import { safeFetch, assertPublicUrl } from "../safeFetch";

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

/** JS-render yedeği: Playwright kuruluysa kullanır, değilse null (v1'de opsiyonel). */
export async function fetchHtmlHeadless(url: string, ua: string): Promise<{ ok: boolean; html?: string; error?: string }> {
  try {
    await assertPublicUrl(url); // SSRF: headless tarayıcı dahili adrese gitmesin
    const mod = await (import(/* @vite-ignore */ ("playwright" as string)).catch(() => null)) as null | { chromium: { launch: () => Promise<{ newPage: (o: { userAgent: string }) => Promise<{ goto: (u: string, o: object) => Promise<unknown>; content: () => Promise<string> }>; close: () => Promise<void> }> } };
    if (!mod) return { ok: false, error: "headless-unavailable" };
    const browser = await mod.chromium.launch();
    try {
      const page = await browser.newPage({ userAgent: ua });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      return { ok: true, html: await page.content() };
    } finally { await browser.close(); }
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
