import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const db = vi.hoisted(() => ({
  keys: vi.fn(), limit: vi.fn(), count: vi.fn(), log: vi.fn(), insert: vi.fn(), cfg: vi.fn(), cf: vi.fn(),
}));
// Müşteriye gösterilen fiyat (yönetim tablosu) — testte gerçek maliyet.
vi.mock("../ai/imagePricingServer", () => ({ billedPrice: async (_id: string, usd: number) => usd }));
const gen = vi.hoisted(() => ({ text: vi.fn() }));
vi.mock("../ai/generate", () => ({ generateText: gen.text }));
vi.mock("@velocity/db", () => ({
  getImageProviderKeysForTenant: db.keys, getTenantLimit: db.limit, countAiRequestsThisMonth: db.count,
  logAiUsage: db.log, insertStudioImage: db.insert, getActiveAiConfigForTenant: db.cfg, getCloudflareAiCreds: db.cf,
}));
const io = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), rmbg: vi.fn() }));
vi.mock("./io", () => ({ loadImageBytes: io.load, saveStudioFile: io.save, falRemoveBackground: io.rmbg }));

import { generateAiProductImage, planImageSet } from "./ai";
import { buildAiPrompt, nearestRatio, AI_TEMPLATES } from "./aiCatalog";
import { DEFAULT_STUDIO } from "./settings";

const scene = async (bg: { r: number; g: number; b: number }, w = 1024, h = 1024) =>
  sharp({ create: { width: w, height: h, channels: 3, background: bg } })
    .composite([{ input: await sharp({ create: { width: 300, height: 500, channels: 3, background: { r: 200, g: 30, b: 30 } } }).png().toBuffer(), left: 362, top: 262 }])
    .png().toBuffer();

const TID = "11111111-1111-4111-8111-111111111111";
const msc = { id: "22222222-2222-4222-8222-222222222222", name: "Kraf Telli Dosya" };
let fetchBodies: { url: string; body: unknown }[] = [];

beforeEach(() => {
  vi.resetAllMocks(); fetchBodies = [];
  db.keys.mockResolvedValue({ fal: "fal-key", ideogram: "ideo-key", pexels: null, unsplash: null, gemini: null });
  db.limit.mockResolvedValue(null); db.count.mockResolvedValue(0); db.log.mockResolvedValue(undefined);
  db.insert.mockResolvedValue({ id: "h1" });
  io.save.mockResolvedValue("/uploads/studio/x/abc.webp");
});

function mockFetch(result: Buffer) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    fetchBodies.push({ url, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    if (url.includes("ideogram")) return new Response(JSON.stringify({ data: [{ url: `data:image/png;base64,${result.toString("base64")}`, is_image_safe: true }] }), { status: 200 });
    return new Response(JSON.stringify({ images: [{ url: `data:image/png;base64,${result.toString("base64")}` }] }), { status: 200 });
  }));
}

describe("AI ürün görseli", () => {
  it("Cloudflare (ücretsiz, yalnız metin): ürün fotoğrafı indirilmez, tarif gider; bağlantı yoksa üretmez", async () => {
    db.cf.mockResolvedValue({ accountId: "a".repeat(32), token: "cf-token" });
    const img = await scene({ r: 90, g: 140, b: 200 }, 1024, 1024);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      fetchBodies.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ success: true, result: { image: img.toString("base64") } }), { status: 200 });
    }));
    const r = await generateAiProductImage(TID, null, msc, { sourceUrl: "", role: "alt", templateId: "desk", modelId: "cf:flux-schnell", settings: DEFAULT_STUDIO, visual: "a hexagonal low poly planter", printReference: true });
    expect(io.load).not.toHaveBeenCalled();
    expect(fetchBodies[0].url).toBe(`https://api.cloudflare.com/client/v4/accounts/${"a".repeat(32)}/ai/run/@cf/black-forest-labs/flux-1-schnell`);
    expect((fetchBodies[0].body as { prompt: string }).prompt).toContain("hexagonal low poly planter");
    expect((fetchBodies[0].body as { prompt: string }).prompt).toContain("3D printing");
    expect(r.costUsd).toBe(0);
    db.cf.mockResolvedValue(null);
    await expect(generateAiProductImage(TID, null, msc, { sourceUrl: "", role: "alt", templateId: "desk", modelId: "cf:flux-schnell", settings: DEFAULT_STUDIO })).rejects.toThrow(/Cloudflare bağlantısı yok/);
  });
  it("baskılı ürün referansı (fal): kaynak görsel yalnız biçim referansı — arka plan/yazı kopyalanmaz", () => {
    const p = buildAiPrompt(AI_TEMPLATES[0], { provider: "fal", printReference: true, productName: "Saksı", visual: "a planter" });
    expect(p).toContain("ONLY as a reference");
    expect(p).not.toContain("keep it IDENTICAL");
  });
  it("kalıp istemi ürün sadakatini zorlar; referans ve ek tarif eklenir; Ideogram yalnız arka plan alır", () => {
    const t = AI_TEMPLATES.find((x) => x.id === "desk")!;
    const p = buildAiPrompt(t, { userPrompt: "ahşap masa", hasReference: true, productName: "Kraf", provider: "fal" });
    expect(p).toContain("keep it IDENTICAL"); expect(p).toContain("SECOND image"); expect(p).toContain("ahşap masa");
    expect(buildAiPrompt(t, { provider: "ideogram" })).toMatch(/^Background:/);
    expect(nearestRatio(1000, 1000)).toBe("1:1"); expect(nearestRatio(1080, 1350)).toBe("4:5");
  });
  it("alternatif (fal Nano Banana): kaynak + referans data URI olarak gider; sonuç kesin px'e oturur; maliyet loglanır", async () => {
    io.load.mockImplementation(async (u: string) => (u === "/uploads/ref.png" ? scene({ r: 10, g: 200, b: 10 }, 800, 800) : scene({ r: 255, g: 255, b: 255 })));
    mockFetch(await scene({ r: 120, g: 140, b: 220 }, 1024, 1024));
    const s = { ...DEFAULT_STUDIO, width: 1080, height: 1350 };
    const r = await generateAiProductImage(TID, null, msc, { sourceUrl: "/uploads/src.png", role: "alt", templateId: "desk", modelId: "fal:nano-banana", userPrompt: "x", referenceUrl: "/uploads/ref.png", settings: s });
    const sent = fetchBodies[0];
    expect(sent.url).toBe("https://fal.run/fal-ai/nano-banana/edit");
    expect((sent.body as { image_urls: string[] }).image_urls).toHaveLength(2);
    expect((sent.body as { aspect_ratio: string }).aspect_ratio).toBe("4:5");
    expect(await sharp(r.result.data).metadata()).toMatchObject({ width: 1080, height: 1350 });
    expect(db.log).toHaveBeenCalledWith(expect.objectContaining({ feature: "product_image", outputTokens: 1, outputUsdPer1m: 39000 }));
    expect(db.insert).toHaveBeenCalledWith(TID, expect.objectContaining({ kind: "ai", provider: "fal", model: "fal:nano-banana" }));
  });
  it("ana görsel: beyaz zemin standardından geçer (kırp + doluluk); ana görselde sahne kalıbı reddedilir", async () => {
    io.load.mockResolvedValue(await scene({ r: 255, g: 255, b: 255 }));
    mockFetch(await scene({ r: 255, g: 255, b: 255 }, 1024, 1024));
    const r = await generateAiProductImage(TID, null, msc, { sourceUrl: "/uploads/src.png", role: "main", templateId: "white", modelId: "fal:flux-kontext", settings: DEFAULT_STUDIO });
    expect((fetchBodies[0].body as { image_url: string }).image_url).toMatch(/^data:image\/png;base64,/);
    expect(await sharp(r.result.data).metadata()).toMatchObject({ width: 1000, height: 1000 });
    await expect(generateAiProductImage(TID, null, msc, { sourceUrl: "/uploads/src.png", role: "main", templateId: "desk", modelId: "fal:nano-banana", settings: DEFAULT_STUDIO })).rejects.toThrow(/beyaz zemin/);
  });
  it("Ideogram multipart; anahtar yoksa ve kota dolduysa üretmez (istek atılmaz)", async () => {
    io.load.mockResolvedValue(await scene({ r: 255, g: 255, b: 255 }));
    mockFetch(await scene({ r: 90, g: 90, b: 90 }, 1024, 1024));
    await generateAiProductImage(TID, null, msc, { sourceUrl: "/uploads/src.png", role: "alt", templateId: "color", modelId: "ideogram:replace-bg", settings: DEFAULT_STUDIO });
    expect(fetchBodies[0].body).toBeInstanceOf(FormData);
    expect((fetchBodies[0].body as FormData).get("prompt")).toMatch(/^Background:/);
    fetchBodies = [];
    db.keys.mockResolvedValue({ fal: null, ideogram: null, pexels: null, unsplash: null, gemini: null });
    await expect(generateAiProductImage(TID, null, msc, { sourceUrl: "/uploads/src.png", role: "alt", templateId: "color", modelId: "fal:nano-banana", settings: DEFAULT_STUDIO })).rejects.toThrow(/anahtarı tanımlı değil/);
    db.keys.mockResolvedValue({ fal: "k", ideogram: "k", pexels: null, unsplash: null, gemini: null }); db.limit.mockResolvedValue(10); db.count.mockResolvedValue(10);
    await expect(generateAiProductImage(TID, null, msc, { sourceUrl: "/uploads/src.png", role: "alt", templateId: "color", modelId: "fal:nano-banana", settings: DEFAULT_STUDIO })).rejects.toThrow(/kota/);
    expect(fetchBodies).toHaveLength(0);
  });
  it("set planı: özellikleri AI açıklamadan çıkarır; AI yoksa/bozuksa yedek; açılar sabit; set stili isteme girer", async () => {
    const card = { name: "Kraf Laminasyon Filmi", shortDescription: "<p>125 mic, parlak, A4</p>", longDescription: null, category: "Laminasyon" };
    db.cfg.mockResolvedValue({ provider: "gemini", modelId: "x", apiKey: "k" });
    gen.text.mockResolvedValue('```json\n{"items":["glossy finish close-up","A4 size next to a sheet of paper","thickness shown edge-on"]}\n```');
    expect(await planImageSet(TID, card, "features", 3)).toEqual(["glossy finish close-up", "A4 size next to a sheet of paper", "thickness shown edge-on"]);
    expect(gen.text.mock.calls[0][2]).toContain("125 mic, parlak, A4");
    // Üst sınır 10 olsa da AI 2 anlamlı özellik bulduysa 2 üretilir (doldurma yok); istem bunu açıkça söyler.
    gen.text.mockResolvedValueOnce('{"items":["glossy close-up","glossy close-up","A4 size"]}');
    expect(await planImageSet(TID, card, "features", 10)).toEqual(["glossy close-up", "A4 size"]);
    expect(gen.text.mock.calls[1][2]).toMatch(/between 1 and 10 items[\s\S]*do NOT pad/);
    expect(await planImageSet(TID, card, "angles", 10)).toHaveLength(6);
    gen.text.mockRejectedValue(new Error("down"));
    expect(await planImageSet(TID, card, "usage", 2)).toHaveLength(2);
    db.cfg.mockResolvedValue(null);
    expect(await planImageSet(TID, card, "features", 4)).toHaveLength(4);
    expect(await planImageSet(TID, card, "angles", 3)).toEqual(expect.arrayContaining([expect.stringContaining("three-quarter")]));
    const p = buildAiPrompt(AI_TEMPLATES[1], { provider: "fal", direction: "glossy close-up", inSet: true });
    expect(p).toContain("Scene focus for this image: glossy close-up"); expect(p).toContain("coherent product image set");
  });
});
