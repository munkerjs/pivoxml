import { describe, it, expect, vi, beforeEach } from "vitest";
import sharp from "sharp";

const db = vi.hoisted(() => ({ article: vi.fn(), keys: vi.fn(), limit: vi.fn(), count: vi.fn(), log: vi.fn(), save: vi.fn() }));
vi.mock("@velocity/db", () => ({
  getAffiliateArticle: db.article, getImageProviderKeysForTenant: db.keys, getTenantLimit: db.limit, countAiRequestsThisMonth: db.count,
  logAiUsage: db.log, saveAffiliateArticle: db.save,
}));
vi.mock("../ai/imagePricingServer", () => ({ billedPrice: async (_: string, c: number) => c }));
vi.mock("../safeFetch", () => ({ safeFetch: async () => new Response(new Uint8Array(png)) }));
vi.mock("../imageStudio/io", () => ({ saveStudioFile: vi.fn(async () => "/uploads/studio/11111111-1111-1111-1111-111111111111/abcdefabcdefabcdefabcdef.jpg"), loadImageBytes: vi.fn() }));

let png: Buffer;
import { attachIdeogramImages } from "./ideogramImages";

const article = { id: "a1", kind: "project", lang: "en", title: "T", productIds: ["p"], options: {}, edited: false, data: {
  title: "T", scene: "same room", heroQuery: "shelf", steps: [{ title: "One", text: "x" }, { title: "Two", text: "y" }, { title: "Three", text: "z" }],
} };

describe("attachIdeogramImages", () => {
  beforeEach(async () => {
    png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).png().toBuffer();
    vi.clearAllMocks();
    db.article.mockResolvedValue(article); db.keys.mockResolvedValue({ ideogram: "k" }); db.limit.mockResolvedValue(null); db.count.mockResolvedValue(0);
    db.log.mockResolvedValue(undefined); db.save.mockResolvedValue({ id: "a1" });
  });
  it("önce 1. adımı üretir, gerisi onu stil referansı alır; aynı tohum", async () => {
    const forms: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => { forms.push(init.body as FormData); return new Response(JSON.stringify({ data: [{ url: "https://ideogram.ai/x.png" }] })); }));
    const r = await attachIdeogramImages("t", "a1");
    expect(r).toMatchObject({ made: 4, failed: 0 });
    expect(forms[0].get("style_reference_images")).toBeNull();
    expect(forms[0].get("style_type")).toBe("REALISTIC");
    expect(forms.slice(1).every((f) => f.get("style_type") === "GENERAL")).toBe(true);
    expect(forms.slice(1).every((f) => f.get("style_reference_images") instanceof Blob)).toBe(true);
    expect(new Set(forms.map((f) => f.get("seed"))).size).toBe(1);
    expect(forms.at(-1)!.get("aspect_ratio")).toBe("2x3");
    expect(db.save).toHaveBeenCalledOnce();
    expect(r.content!.steps.every((s) => s.image?.ai)).toBe(true);
  });
  it("AI kotası yetmezse hiç istek atmaz", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    db.limit.mockResolvedValue(10); db.count.mockResolvedValue(8);
    const r = await attachIdeogramImages("t", "a1");
    expect(f).not.toHaveBeenCalled();
    expect(r.error).toMatch(/kota/);
  });
  it("hata veren görsel diğerlerini durdurmaz", async () => {
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => (++n === 2 ? new Response("", { status: 500 }) : new Response(JSON.stringify({ data: [{ url: "https://ideogram.ai/x.png" }] })))));
    const r = await attachIdeogramImages("t", "a1");
    expect(r).toMatchObject({ made: 3, failed: 1 });
  });
});
