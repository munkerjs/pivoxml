import { describe, it, expect } from "vitest";
import { classifyLicense, ccCode } from "./license";
import { detectPrintSource, parsePrintPage, detectDimensions, detectMaterials, isBotWall } from "./parse";
import { printedMargin } from "./pricing";
import { computeMscPricing } from "../msc/pricing";

describe("classifyLicense", () => {
  it("Standard Digital File License → yasak", () => {
    const l = classifyLicense("Standard Digital File License");
    expect(l.commercial).toBe("forbidden");
  });
  it("CC BY-NC-SA → yasak, CC BY → serbest + atıf", () => {
    expect(classifyLicense("CC BY-NC-SA 4.0").commercial).toBe("forbidden");
    expect(classifyLicense("Creative Commons - Attribution - Noncommercial - Share Alike").commercial).toBe("forbidden");
    const by = classifyLicense("CC BY 4.0");
    expect(by.commercial).toBe("allowed");
    expect(by.attribution).toBe(true);
    expect(classifyLicense("Creative Commons - Attribution - Share Alike").label).toBe("CC BY-SA");
    expect(classifyLicense("BY-SA").commercial).toBe("allowed");
  });
  it("CC0 / kamu malı → serbest; Cults private → yasak; commercial → serbest", () => {
    expect(classifyLicense("CC0").commercial).toBe("allowed");
    expect(classifyLicense("Creative Commons - Public Domain").commercial).toBe("allowed");
    expect(classifyLicense("Cults - Private use").commercial).toBe("forbidden");
    expect(classifyLicense("Commercial Use License").commercial).toBe("allowed");
  });
  it("boş / tanınmayan → bilinmiyor (izin varsayılmaz)", () => {
    expect(classifyLicense("").commercial).toBe("unknown");
    expect(classifyLicense("Some custom terms").commercial).toBe("unknown");
  });
  it("ccCode", () => {
    expect(ccCode("cc by-nc-nd 4.0")).toBe("by-nc-nd");
    expect(ccCode("hello")).toBeNull();
  });
});

describe("detectPrintSource", () => {
  it("siteleri ve kimliği tanır", () => {
    expect(detectPrintSource("https://makerworld.com/en/models/123456-vase?from=search")).toMatchObject({ site: "makerworld", id: "123456", url: "https://makerworld.com/en/models/123456-vase" });
    expect(detectPrintSource("https://www.printables.com/model/98765-planter")).toMatchObject({ site: "printables", id: "98765" });
    expect(detectPrintSource("https://www.thingiverse.com/thing:4242")).toMatchObject({ site: "thingiverse", id: "4242" });
    expect(detectPrintSource("https://cults3d.com/en/3d-model/home/lamp-x")).toMatchObject({ site: "cults3d", id: "lamp-x" });
    expect(detectPrintSource("https://ornek.com/a")?.site).toBe("other");
    expect(detectPrintSource("javascript:alert(1)")).toBeNull();
    expect(detectPrintSource("değil")).toBeNull();
  });
});

describe("ölçü / malzeme", () => {
  it("mm → cm, cm aynen, makul değilse null", () => {
    expect(detectDimensions("Size: 120 x 80 x 45 mm")).toEqual({ en: 12, boy: 8, yukseklik: 4.5, unit: "cm" });
    expect(detectDimensions("12×8×4,5 cm")).toEqual({ en: 12, boy: 8, yukseklik: 4.5, unit: "cm" });
    expect(detectDimensions("bed 256x256x256mm")).toEqual({ en: 25.6, boy: 25.6, yukseklik: 25.6, unit: "cm" });
    expect(detectDimensions("4000 x 4000 x 10 cm")).toBeNull();
    expect(detectDimensions("no size")).toBeNull();
  });
  it("malzemeler", () => {
    expect(detectMaterials("Printed in PETG and pla, supports TPU")).toEqual(["PLA", "PETG", "TPU"]);
    expect(detectMaterials("Use PLA+ for best results")).toEqual(["PLA+"]);
    expect(detectMaterials("10 pcs, plate, replacement")).toEqual([]);
  });
});

describe("parsePrintPage", () => {
  it("MakerWorld __NEXT_DATA__", () => {
    const next = { props: { pageProps: { design: {
      title: "Geometric Planter", summary: "<p>Low poly planter. Size 100 x 100 x 90 mm. Printed in PLA.</p>",
      tags: ["planter", "lowpoly"], license: "BY-NC-SA", coverUrl: "https://cdn.example.com/c.jpg",
      designExtension: { design_pictures: [{ url: "https://cdn.example.com/p1.jpg" }] }, designCreator: { name: "Ada" },
      categories: [{ name: "Home" }, { name: "Garden" }],
    } } } };
    const html = `<html><head><title>Geometric Planter - MakerWorld</title><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(next)}</script></head><body></body></html>`;
    const d = parsePrintPage(html, "https://makerworld.com/en/models/1");
    expect(d.title).toBe("Geometric Planter");
    expect(d.tags).toEqual(["planter", "lowpoly"]);
    expect(d.images).toEqual(["https://cdn.example.com/c.jpg", "https://cdn.example.com/p1.jpg"]);
    expect(d.designer).toBe("Ada");
    expect(d.license.commercial).toBe("forbidden");
    expect(d.materials).toEqual(["PLA"]);
    expect(d.dimensions).toEqual({ en: 10, boy: 10, yukseklik: 9, unit: "cm" });
    expect(d.sourceCategory).toBe("Home > Garden");
  });
  it("og meta + CC lisans bağlantısı (Printables tarzı)", () => {
    const html = `<html><head>
      <meta property="og:title" content="Cable Clip | Printables.com"><meta property="og:description" content="Simple cable clip">
      <meta property="og:image" content="/media/x.png"><meta name="keywords" content="cable, clip, desk">
      </head><body><main><p>License</p><a href="https://creativecommons.org/licenses/by/4.0/">CC BY</a></main></body></html>`;
    const d = parsePrintPage(html, "https://www.printables.com/model/5-cable-clip");
    expect(d.title).toBe("Cable Clip");
    expect(d.description).toBe("Simple cable clip");
    expect(d.images).toEqual(["https://www.printables.com/media/x.png"]);
    expect(d.tags).toEqual(["cable", "clip", "desk"]);
    expect(d.license.label).toBe("CC BY 4.0");
    expect(d.license.commercial).toBe("allowed");
  });
  it("JSON-LD + sayfa metninde lisans", () => {
    const ld = { "@context": "https://schema.org", "@type": "Product", name: "Dragon", description: "Articulated dragon", image: ["https://x.com/d.jpg"], author: { name: "Bo" } };
    const html = `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><main>License: Standard Digital File License</main></body></html>`;
    const d = parsePrintPage(html, "https://ornek.com/dragon");
    expect(d.title).toBe("Dragon");
    expect(d.designer).toBe("Bo");
    expect(d.license.commercial).toBe("forbidden");
  });
});

describe("isBotWall", () => {
  it("Cloudflare doğrulama sayfasını tanır", () => {
    expect(isBotWall("<html><head><title>Just a moment...</title></head><body>cf-chl-</body></html>")).toBe(true);
    expect(isBotWall("<html><head><title>Planter</title></head></html>")).toBe(false);
  });
});

describe("printedMargin", () => {
  it("fiyat motoru aynı satış fiyatını üretir", () => {
    const p = printedMargin(100, 300, 20);
    expect(p.ok).toBe(true);
    const out = computeMscPricing({ listPrice: 100, fxRate: 1, discounts: [], supplierMargin: 0, marginValue: p.marginValue, marginType: "fixed", vatRate: 20, extraShipping: 0 });
    expect(Math.round(out.saleIncVatTRY * 100) / 100).toBe(300);
  });
  it("zararına satış ve geçersiz girdi reddedilir", () => {
    expect(printedMargin(100, 110, 20).ok).toBe(false);
    expect(printedMargin(0, 110, 20).ok).toBe(false);
  });
});

import { normalizePrintedAnalysis, buildPrintedPrompt, slugifyTr, cleanHtml } from "./ai";

describe("normalizePrintedAnalysis", () => {
  const opts = [{ value: "Saksılar", label: "Ev & Yaşam › Saksılar" }, { value: "Ev & Yaşam", label: "Ev & Yaşam" }];
  it("mevcut kategoriyi yol ile eşler, riskli ifadeyi atar, bağlantıyı siler", () => {
    const a = normalizePrintedAnalysis({
      name: "Orijinal Geometrik Saksı", metaTitle: "Lisanslı saksı", longDescription: '<h2 class="x">Başlık</h2><a href="https://x">link</a><script>1</script>',
      category: { existing: "ev & yaşam > saksılar", newPath: ["X"] }, metaKeywords: ["saksı"], visualPrompt: "A low poly planter",
    }, opts, "Planter");
    expect(a.name).toBe("Geometrik Saksı");
    expect(a.metaTitle).toBe("saksı");
    expect(a.longDescription).toBe("<h2>Başlık</h2>link");
    expect(a.category.existing).toEqual(opts[0]);
    expect(a.category.newPath).toEqual([]);
    expect(a.sefUrl).toBe("geometrik-saksi");
  });
  it("eşleşmezse yeni yol (≤3 düzey); boş yanıtta başlığa düşer", () => {
    const a = normalizePrintedAnalysis({ category: { existing: "Yok", newPath: "Hobi › Masa Oyunları › Zarlar › Fazla" } }, opts, "Dice Tower");
    expect(a.category.existing).toBeNull();
    expect(a.category.newPath).toEqual(["Hobi", "Masa Oyunları", "Zarlar"]);
    expect(a.name).toBe("Dice Tower");
  });
  it("yardımcılar", () => {
    expect(slugifyTr("Çiçek Saksısı İç Mekân")).toBe("cicek-saksisi-ic-mekan");
    expect(cleanHtml('<p style="x">a</p><img src=x>')).toBe("<p>a</p>");
    const p = buildPrintedPrompt("makerworld", { title: "Vase", description: "d", tags: ["a"], images: [], videos: [], designer: "", license: { raw: "", label: "", commercial: "unknown", note: "", attribution: false }, materials: ["PLA"], dimensions: null, sourceCategory: "" }, ["Ev › Vazo"]);
    expect(p).toContain("- Ev › Vazo");
    expect(p).toContain("Malzeme: PLA");
  });
});

import { printExtOf, sniffPrintFile, slicerOpenUrl } from "./printFiles";
import { signPrintToken, verifyPrintToken } from "./printToken";

describe("baskı dosyaları", () => {
  it("uzantı + içerik imzası", () => {
    expect(printExtOf("Kalemlik.gcode.3mf")).toBe("3mf");
    expect(printExtOf("a.STL")).toBe("stl");
    expect(printExtOf("virus.exe")).toBeNull();
    expect(sniffPrintFile("3mf", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true);
    expect(sniffPrintFile("3mf", new TextEncoder().encode("solid x"))).toBe(false);
    expect(sniffPrintFile("step", new TextEncoder().encode("ISO-10303-21;\nHEADER;"))).toBe(true);
    expect(sniffPrintFile("gcode", new TextEncoder().encode("; generated\nG28\nG1 X10"))).toBe(true);
    expect(sniffPrintFile("gcode", new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]))).toBe(false);
    expect(sniffPrintFile("stl", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
  });
  it("imzalı belirteç: doğrular, süresi geçeni/değiştirileni reddeder", () => {
    const tid = "11111111-1111-4111-8111-111111111111", fid = "a".repeat(32), sec = "s3cret";
    const t = signPrintToken(tid, fid, 2_000_000_000, sec);
    expect(verifyPrintToken(t, sec, 1_900_000_000)).toEqual({ tenantId: tid, fileId: fid });
    expect(verifyPrintToken(t, sec, 2_100_000_000)).toBeNull();
    expect(verifyPrintToken(t, "baska", 1_900_000_000)).toBeNull();
    expect(verifyPrintToken(t.replace("aaaa", "aaab"), sec, 1_900_000_000)).toBeNull();
  });
  it("dilimleyici adresi", () => {
    expect(slicerOpenUrl("bambu", "https://x.com/api/print-files/t?n=a b.3mf")).toBe("bambustudio://open?file=https%3A%2F%2Fx.com%2Fapi%2Fprint-files%2Ft%3Fn%3Da%20b.3mf");
  });
});

describe("yer imi köprüsü", () => {
  it("origin türü ve mesaj doğrulama", async () => {
    const { bridgeOriginKind, parseBridgeMessage, buildPrintBookmarklet, BRIDGE_PAGE } = await import("./bookmarklet");
    expect(bridgeOriginKind("https://makerworld.com")).toBe("known");
    expect(bridgeOriginKind("https://www.printables.com")).toBe("known");
    expect(bridgeOriginKind("https://evil-printables.com.attacker.io")).toBe("other");
    expect(bridgeOriginKind("http://makerworld.com")).toBeNull();
    const html = "<html>" + "x".repeat(300) + "</html>";
    expect(parseBridgeMessage({ type: BRIDGE_PAGE, url: "https://makerworld.com/en/models/1", html }, "https://makerworld.com")?.url).toBe("https://makerworld.com/en/models/1");
    expect(parseBridgeMessage({ type: BRIDGE_PAGE, url: "https://other.com/x", html }, "https://makerworld.com")).toBeNull();
    expect(parseBridgeMessage({ type: "x", url: "https://makerworld.com/a", html }, "https://makerworld.com")).toBeNull();
    const code = buildPrintBookmarklet("https://panel.pivoxml.com");
    expect(code.startsWith("javascript:")).toBe(true);
    const js = decodeURIComponent(code.slice(11));
    expect(js).toContain('var A="https://panel.pivoxml.com"');
    expect(() => new Function(js)).not.toThrow(); // sözdizimi geçerli
  });
});

describe("yer imi: eskimiş __NEXT_DATA__", () => {
  it("model numarası adresle uyuşmazsa gömülü veri yok sayılır", async () => {
    const { parsePrintPage } = await import("./parse");
    const nd = JSON.stringify({ props: { pageProps: { design: { id: 111, title: "Eski Model", summary: "eski" } } } });
    const html = `<html><head><title>Yeni Vazo | MakerWorld</title><meta property="og:title" content="Yeni Vazo"></head><body><script id="__NEXT_DATA__" type="application/json">${nd}</script><main>yeni açıklama</main></body></html>`;
    expect(parsePrintPage(html, "https://makerworld.com/en/models/222").title).toBe("Yeni Vazo");
    expect(parsePrintPage(html, "https://makerworld.com/en/models/111").title).toBe("Eski Model");
  });
});

describe("detectVideos", () => {
  it("YouTube gömmeleri, izleme bağlantıları ve JSON içindeki mp4 bulunur; tekrarlar atılır", async () => {
    const { detectVideos } = await import("./parse");
    const html = `<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0"></iframe>
      <a href="https://youtu.be/dQw4w9WgXcQ">x</a><a href="https://www.youtube.com/watch?feature=share&v=abcdefghijk">y</a>
      <a href="https://www.youtube.com/@makerworld">kanal</a>
      <script type="application/json">{"v":"https:\\/\\/cdn.example.com\\/clip.mp4?x=1"}</script>
      <video src="//cdn.example.com/b.webm"></video>`;
    expect(detectVideos(html, "https://makerworld.com/en/models/1")).toEqual([
      { kind: "youtube", id: "dQw4w9WgXcQ" },
      { kind: "youtube", id: "abcdefghijk" },
      { kind: "file", url: "https://cdn.example.com/clip.mp4?x=1" },
      { kind: "file", url: "https://cdn.example.com/b.webm" },
    ]);
  });
  it("yer imi iframe ve videoları silmez (videolar okunabilsin)", async () => {
    const { buildPrintBookmarklet } = await import("./bookmarklet");
    const js = buildPrintBookmarklet("https://app.pivoxml.com");
    expect(js).not.toMatch(/noscript,iframe|,video,/);
  });
});
