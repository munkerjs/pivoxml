import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ route: vi.fn(), log: vi.fn(async () => {}) }));
vi.mock("@velocity/db", () => ({
  logAiUsage: db.log,
  getTenantLimit: vi.fn(async () => null),
  countAiRequestsThisMonth: vi.fn(async () => 0),
  resolveAiRoute: db.route,
}));
import { generateText, aiGroupOf, clearAiRouteCache } from "./generate";

const paid = { provider: "openai", modelId: "gpt-paid", apiKey: "k", tenantId: "t" } as Parameters<typeof generateText>[0];
const free = (id: string, ref: string) => ({ provider: "openai_compat", modelId: id, apiKey: "fk", tenantId: "t", ref, baseUrl: `https://${ref}.example/v1`, vendor: ref, inputUsd: 0, outputUsd: 0 });
const ok = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 3 } }));

beforeEach(() => { vi.restoreAllMocks(); db.route.mockReset(); db.log.mockClear(); clearAiRouteCache(); });

it("özellik adı doğru gruba düşer", () => {
  expect(aiGroupOf("seo-generation")).toBe("seo");
  expect(aiGroupOf("assistant")).toBe("assistant");
  expect(aiGroupOf("product-analysis")).toBe("analysis");
  expect(aiGroupOf("legal-pages")).toBe("content");
  expect(aiGroupOf(undefined)).toBe("content");
});

it("ücretsiz model 429 verince sıradakine, o da düşerse aktif (ücretli) modele geçer", async () => {
  db.route.mockResolvedValue([free("m1", "groq"), free("m2", "cerebras")]);
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    urls.push(url);
    if (url.includes("groq")) return new Response("rate limit", { status: 429, headers: { "retry-after": "20" } });
    if (url.includes("cerebras")) return new Response("boom", { status: 503 });
    return ok("paid answer");
  }));
  const out = await generateText(paid, "s", "u", 50, { feature: "blog", json: false });
  expect(out).toBe("paid answer");
  expect(urls).toEqual(["https://groq.example/v1/chat/completions", "https://cerebras.example/v1/chat/completions", "https://api.openai.com/v1/chat/completions"]);
  // Ücretsiz modelin maliyeti 0 fiyatla loglanır (katalog araması yapılmaz).
  expect(db.log).toHaveBeenCalledWith(expect.objectContaining({ provider: "groq", status: "error", inputUsdPer1m: 0, outputUsdPer1m: 0 }));
});

it("kotası dolan model bekleme süresince atlanır", async () => {
  db.route.mockResolvedValue([free("m1", "groq"), free("m2", "cerebras")]);
  let groqCalls = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("groq")) { groqCalls++; return new Response("rate limit", { status: 429, headers: { "retry-after": "600" } }); }
    return ok(`ok-${url.includes("cerebras") ? "c" : "p"}`);
  }));
  expect(await generateText(paid, "s", "u", 50, { feature: "blog", json: false })).toBe("ok-c");
  expect(await generateText(paid, "s", "u", 50, { feature: "blog", json: false })).toBe("ok-c");
  expect(groqCalls).toBe(1);
});

it("bütçeli (strict) çağrı rotaya girmez, verilen modelle gider", async () => {
  db.route.mockResolvedValue([free("m1", "groq")]);
  const f = vi.fn(async () => ok('{"a":1}'));
  vi.stubGlobal("fetch", f);
  await generateText(paid, "s", "u", 50, { strict: true, onUsage: async () => {} });
  expect(f).toHaveBeenCalledTimes(1);
  expect(String((f.mock.calls[0] as unknown[])[0])).toContain("api.openai.com");
  expect(db.route).not.toHaveBeenCalled();
});

it("OpenAI uyumlu yanıttaki <think> bloğu atılır, JSON modu desteklenmezse JSON'suz tekrar denenir", async () => {
  db.route.mockResolvedValue([free("r1", "openrouter")]);
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
    n++;
    const body = JSON.parse(String(init.body));
    if (body.response_format) return new Response("response_format json_object is not supported", { status: 400 });
    return ok('<think>uzun düşünce</think>{"ok":true}');
  }));
  expect(await generateText(paid, "s", "u", 50, { feature: "category-tree" })).toBe('{"ok":true}');
  expect(n).toBe(2);
});

it("kayıtlı sıra yokken otomatik sıra: ücretsizler önce, sağlayıcı önceliğiyle; kapalı/anahtarsız atlanır", async () => {
  const { implicitRoute } = await vi.importActual<typeof import("@velocity/db")>("@velocity/db");
  const conns = [
    { id: "x", preset: "deepseek", enabled: true, apiKeyEnc: "e", models: [{ id: "deepseek-chat", inputUsd: 0.28, outputUsd: 0.42 }] },
    { id: "g", preset: "groq", enabled: true, apiKeyEnc: "e", models: [{ id: "gpt-oss", inputUsd: 0, outputUsd: 0 }] },
    { id: "o", preset: "google", enabled: true, apiKeyEnc: "e", models: [{ id: "flash", inputUsd: 0, outputUsd: 0 }, { id: "lite", inputUsd: 0, outputUsd: 0 }] },
    { id: "off", preset: "cerebras", enabled: false, apiKeyEnc: "e", models: [{ id: "q" }] },
    { id: "nokey", preset: "cerebras", enabled: true, apiKeyEnc: null, models: [{ id: "q" }] },
  ];
  expect(implicitRoute(conns)).toEqual([{ ref: "o", model: "flash" }, { ref: "o", model: "lite" }, { ref: "g", model: "gpt-oss" }, { ref: "x", model: "deepseek-chat" }]);
});

it("freeOnly: ücretsizler kotadaysa ücretli modele GEÇMEZ, bekleme süresiyle AiFreeExhaustedError atar", async () => {
  const { AiFreeExhaustedError } = await import("./generate");
  db.route.mockResolvedValue([free("m1", "groq")]);
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { urls.push(url); return new Response("rate", { status: 429, headers: { "retry-after": "40" } }); }));
  await expect(generateText(paid, "s", "u", 50, { feature: "product-content", freeOnly: true })).rejects.toBeInstanceOf(AiFreeExhaustedError);
  expect(urls.some((u) => u.includes("api.openai.com"))).toBe(false);
  // Bekleme süresince tekrar çağrı istek atmadan hemen bekleme bildirir.
  const e = await generateText(paid, "s", "u", 50, { feature: "product-content", freeOnly: true }).catch((x) => x);
  expect(e).toBeInstanceOf(AiFreeExhaustedError);
  expect((e as InstanceType<typeof AiFreeExhaustedError>).retryAfterMs).toBeGreaterThan(30_000);
  expect(urls.length).toBe(1);
});
