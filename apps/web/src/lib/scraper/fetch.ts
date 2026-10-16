import { assertPublicUrl } from "../safeFetch";

export { userAgentFor, fetchHtml } from "./fetchBasic";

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
