import { describe, expect, it } from "vitest";
import { classifyAgent, botLabel } from "./agents";

describe("feed okuyucu sınıflandırma", () => {
  it("bilinen botlar", () => {
    expect(classifyAgent("Mozilla/5.0 (compatible; Google-Shopping/1.0)")).toBe("google_merchant");
    expect(classifyAgent("Mozilla/5.0 (X11; Linux x86_64; Storebot-Google/1.0) AppleWebKit/537.36")).toBe("google_merchant");
    expect(classifyAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe("googlebot");
    expect(classifyAgent("Google-Site-Verification/1.0")).toBe("google_other");
    expect(classifyAgent("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)")).toBe("meta");
    expect(classifyAgent("meta-externalagent/1.1")).toBe("meta");
    expect(classifyAgent("AkakceBot/2.0")).toBe("akakce");
    expect(classifyAgent("Mozilla/5.0 (compatible; bingbot/2.0)")).toBe("bing");
    expect(classifyAgent("Mozilla/5.0 (compatible; AhrefsBot/7.0)")).toBe("seo");
    expect(classifyAgent("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)")).toBe("ai");
  });
  it("betik, tarayıcı, bilinmeyen", () => {
    expect(classifyAgent("curl/8.4.0")).toBe("script");
    expect(classifyAgent("python-requests/2.31")).toBe("script");
    expect(classifyAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36")).toBe("browser");
    expect(classifyAgent("SomeFeedReader/1.0")).toBe("bot_other");
    expect(classifyAgent("XYZ")).toBe("other");
    expect(classifyAgent("")).toBe("unknown");
    expect(botLabel("akakce")).toBe("Akakçe");
  });
});
