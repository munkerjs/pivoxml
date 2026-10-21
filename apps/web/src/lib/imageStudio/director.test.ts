import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
const m = vi.hoisted(() => ({ cfg: vi.fn(), text: vi.fn() }));
vi.mock("@velocity/db", () => ({ getActiveAiConfigForTenant: m.cfg }));
vi.mock("../ai/generate", () => ({ generateText: m.text }));
import { adviseShotPlan, parseDirectorPlan } from "./director";

const card = { name: "Kraf Torba Zarf 17x25 cm 110 gr 500'lü Koli", category: "Zarflar", brand: "Kraf", shortDescription: "Kraft kağıt, silikonlu bant", longDescription: null, en: null, boy: null, yukseklik: null, weight: null, orderIncrement: 1 };
const plan = JSON.stringify({
  summary: "Boyut ve gramaj kararı belirleyici.", mainImageTip: "Önden, beyaz zeminde.", specs: ["110 g/m²"],
  shots: [
    { title: "Ofiste kullanım", purpose: "Kullanım bağlamı", kind: "scene", template: "desk", direction: "envelope on a desk with documents" },
    { title: "Ölçüler", purpose: "Boyutu kavrama", kind: "dims", template: "x", direction: "" },
    { title: "Ölçüler 2", purpose: "tekrar", kind: "dims", template: "x", direction: "" },
    { title: "Bilinmeyen kalıp", purpose: "p", kind: "weird", template: "nope", direction: "close-up of the self-seal strip" },
    { title: "Koli", purpose: "Nasıl gelir", kind: "pack", template: "x", direction: "" },
  ],
});

beforeEach(() => { vi.resetAllMocks(); m.cfg.mockResolvedValue({ provider: "gemini", modelId: "g", apiKey: "k" }); });

describe("AI Art Director", () => {
  it("planı temizler: geçersiz tür→scene, geçersiz kalıp→lifestyle, özel türler tekil, sınır", () => {
    const p = parseDirectorPlan("```json\n" + plan + "\n```", 10);
    expect(p.shots.map((x) => x.kind)).toEqual(["scene", "dims", "scene", "pack"]);
    expect(p.shots[2].template).toBe("lifestyle");
    expect(parseDirectorPlan(plan, 2).shots).toHaveLength(2);
    expect(p.summary).toContain("gramaj");
  });
  it("ürün fotoğrafı + algılanan ölçü/gramaj/paket isteme girer; görselsiz model hatasında fotoğrafsız tekrar dener", async () => {
    const img = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c96" } }).png().toBuffer();
    m.text.mockRejectedValueOnce(new Error("image not supported")).mockResolvedValueOnce(plan);
    const p = await adviseShotPlan("t", card, img, 8);
    expect(m.text).toHaveBeenCalledTimes(2);
    const [, , user, , opts1] = m.text.mock.calls[0];
    expect(user).toContain("17 × 25 cm"); expect(user).toContain("110 gr"); expect(user).toContain("500 adet koli");
    expect(opts1.images).toHaveLength(1);
    expect(m.text.mock.calls[1][4].images).toBeUndefined();
    expect(p.shots.length).toBeGreaterThan(0);
  });
  it("ölçü/teknik değer yoksa ölçü/özellik sırası düşer; etikette sayısız iddia kalmaz", async () => {
    const noData = { ...card, name: "Mutlusan Rı-tech 2li Topraklı Grup Priz" };
    m.text.mockResolvedValue(JSON.stringify({ summary: "s", mainImageTip: "", specs: ["Su Geçirmez", "Ultra Net"], shots: [
      { title: "Montaj", purpose: "p", kind: "scene", template: "lifestyle", direction: "mounted on a wall" },
      { title: "Ölçü", purpose: "p", kind: "dims" }, { title: "Etiket", purpose: "p", kind: "spec" } ] }));
    const p = await adviseShotPlan("t", noData, null);
    expect(p.shots.map((x) => x.kind)).toEqual(["scene"]);
    expect(p.specs).toEqual([]);
  });
  it("AI modeli yoksa açık hata", async () => {
    m.cfg.mockResolvedValue(null);
    await expect(adviseShotPlan("t", card, null)).rejects.toThrow(/AI modeli/);
  });
});
