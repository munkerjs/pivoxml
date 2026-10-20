import { describe, it, expect, vi } from "vitest";
vi.mock("@velocity/db", async () => ({
  executeAssistantQuery: vi.fn(),
  validateAssistantQuery: (
    await import("../../../../../packages/db/src/assistant-tools")
  ).validateAssistantQuery,
}));
vi.mock("../ai/generate", () => ({ generateText: vi.fn() }));
import {
  assistantTimeContext,
  answerAssistant,
  parseAssistantPlan,
  safeAssistantSources,
} from "./engine";
const cfg = {
  tenantId: "10000000-0000-4000-8000-000000000001",
  provider: "openai" as const,
  modelId: "test",
  apiKey: "private",
};
const base = () => ({
  cfg,
  question: "Kraf ürünlerinden kaçında açıklama eksik?",
  history: [],
  rates: { input: 1, output: 2 },
  beforeCall: vi.fn().mockResolvedValue(undefined),
  onUsage: vi.fn().mockResolvedValue(undefined),
});
it("rejects raw SQL, arbitrary tools, cross-tenant filters and oversized plans", () => {
  for (const plan of [
    { queries: [{ tool: "sql", query: "select * from users" }] },
    { queries: [{ tool: "products", tenantId: "other" }] },
    { queries: Array(5).fill({ tool: "overview" }) },
  ])
    expect(() => parseAssistantPlan(JSON.stringify(plan))).toThrow();
  expect(
    parseAssistantPlan(
      '```json\n{"queries":[{"tool":"products","brand":"Kraf","missingDescription":true}]}\n```'
    )
  ).toHaveLength(1);
});
it("queries with server tenant only and records all model calls while attaching trusted sources", async () => {
  const input = base();
  const generate = vi
    .fn()
    .mockImplementation(async (_cfg, _sys, _user, _max, opts) => {
      await opts.onUsage({ inputTokens: 100, outputTokens: 50 });
      return generate.mock.calls.length === 1
        ? ' {"queries":[{"tool":"products","brand":"Kraf","missingDescription":true}]}'
        : generate.mock.calls.length === 2
          ? '{"queries":[]}'
          : "42 ürün";
    });
  const query = vi.fn().mockResolvedValue({
    tool: "products",
    observedAt: "2026-09-29T12:00:00Z",
    data: { total: 42, rows: [] },
    sources: [{ label: "Ürünler", href: "/msc" }],
  });
  const out = await answerAssistant(input, { generate, query });
  expect(query).toHaveBeenCalledWith(cfg.tenantId, {
    tool: "products",
    brand: "Kraf",
    missingDescription: true,
  });
  expect(out.answer).toBe("42 ürün");
  expect(out.sources).toEqual([{ label: "Ürünler", href: "/msc" }]);
  expect(input.beforeCall).toHaveBeenCalledTimes(3);
  expect(input.onUsage).toHaveBeenCalledTimes(3);
  expect(input.onUsage).toHaveBeenCalledWith({
    inputTokens: 100,
    outputTokens: 50,
    costUsd: 0.0002,
  });
  expect(generate.mock.calls[2][2]).toContain('"total":42');
  expect(generate.mock.calls[2][2]).toContain(
    '"query":{"tool":"products","brand":"Kraf","missingDescription":true}'
  );
});
it("bounds tool rounds and does not repeat identical queries", async () => {
  const generate = vi
    .fn()
    .mockResolvedValueOnce('{"queries":[{"tool":"sites"}]}')
    .mockResolvedValueOnce('{"queries":[{"tool":"sites"}]}')
    .mockResolvedValue("Yanıt");
  const query = vi.fn().mockResolvedValue({
    tool: "sites",
    observedAt: new Date().toISOString(),
    data: [],
    sources: [],
  });
  await answerAssistant(base(), { generate, query });
  expect(generate).toHaveBeenCalledTimes(3);
  expect(query).toHaveBeenCalledTimes(1);
});
it("exposes incomplete query evidence without leaking database errors", async () => {
  const generate = vi
    .fn()
    .mockResolvedValueOnce('{"queries":[{"tool":"overview"}]}')
    .mockResolvedValueOnce('{"queries":[]}')
    .mockResolvedValue("Kayıtlar okunamadı.");
  const query = vi
    .fn()
    .mockRejectedValue(new Error("secret postgres://password"));
  await answerAssistant(base(), { generate, query });
  expect(generate.mock.calls[2][2]).not.toContain("password");
  expect(generate.mock.calls[2][2]).toContain("Kayıtlar okunamadı");
});
it("ignores model-external sources and preserves unknown cost", async () => {
  expect(
    safeAssistantSources([
      {
        tool: "overview",
        observedAt: "now",
        data: {},
        sources: [
          { label: "x", href: "https://evil.com" },
          { label: "x", href: "//evil.com" },
          { label: "x", href: "/msc?secret=x" },
          { label: "OK", href: "/msc" },
        ],
      },
    ])
  ).toEqual([{ label: "OK", href: "/msc" }]);
  const input = { ...base(), rates: null };
  const generate = vi.fn().mockImplementation(async (_c, _s, _u, _n, opts) => {
    await opts.onUsage({ inputTokens: 1, outputTokens: 1 });
    return generate.mock.calls.length === 1 ? '{"queries":[]}' : "Merhaba";
  });
  await answerAssistant(input, { generate, query: vi.fn() });
  expect(input.onUsage).toHaveBeenCalledWith({
    inputTokens: 1,
    outputTokens: 1,
    costUsd: null,
  });
});

it("does not contact provider when atomic quota reservation is refused", async () => {
  const generate = vi.fn();
  const input = base();
  input.beforeCall.mockRejectedValue(new Error("quota"));
  await expect(
    answerAssistant(input, { generate, query: vi.fn() })
  ).rejects.toThrow("quota");
  expect(generate).not.toHaveBeenCalled();
});

it("anchors relative marketing dates to the current Turkey calendar", () => {
  expect(assistantTimeContext(new Date("2026-09-29T22:30:00Z"))).toEqual({
    now: "2026-09-29T22:30:00.000Z",
    today: "2026-09-30",
    timeZone: "Europe/Istanbul",
  });
});
it("grounds campaign planning in filtered fresh results and preserves the query scope", async () => {
  const input = {
    ...base(),
    question: "Yeni ürünlerim için kampanya öner",
    history: [
      { role: "assistant" as const, content: "Eski görüşmede 999 ürün vardı." },
    ],
  };
  const generate = vi
    .fn()
    .mockResolvedValueOnce(
      JSON.stringify({
        queries: [
          { tool: "catalog_insights", groupBy: "category", stockAtLeast: 1 },
        ],
      })
    )
    .mockResolvedValueOnce(
      JSON.stringify({
        queries: [
          {
            tool: "products",
            createdAfter: "2026-09-23",
            sort: "newest",
            stockAtLeast: 1,
            limit: 5,
          },
        ],
      })
    )
    .mockResolvedValue("Yeni ürün tanıtımı için öneri");
  const query = vi
    .fn()
    .mockResolvedValueOnce({
      tool: "catalog_insights",
      observedAt: "2026-09-29T12:00:00Z",
      data: { total: 6, groups: [] },
      sources: [],
    })
    .mockResolvedValueOnce({
      tool: "products",
      observedAt: "2026-09-29T12:00:01Z",
      data: {
        total: 2,
        rows: [{ name: "Yeni ürün", created_at: "2026-09-29T11:00:00Z" }],
      },
      sources: [],
    });
  await answerAssistant(input, { generate, query });
  const context = JSON.parse(generate.mock.calls[2][2]);
  expect(context.time.timeZone).toBe("Europe/Istanbul");
  expect(context.results[0].query).toMatchObject({
    tool: "catalog_insights",
    stockAtLeast: 1,
  });
  expect(context.results[1]).toMatchObject({
    query: { createdAfter: "2026-09-23", sort: "newest" },
    data: { total: 2 },
  });
  expect(query).toHaveBeenCalledTimes(2);
});
it("includes file text as untrusted context and images in planner and answer calls", async () => {
  const generate = vi
    .fn()
    .mockResolvedValueOnce('{"queries":[]}')
    .mockResolvedValueOnce("Yanıt");
  await answerAssistant(
    {
      ...base(),
      attachments: [
        {
          name: "x.txt",
          size: 4,
          sha256: "a",
          mimeType: "text/plain",
          text: "DOSYA VERİSİ",
        },
        {
          name: "x.png",
          size: 3,
          sha256: "b",
          mimeType: "image/png",
          base64: "YWJj",
        },
      ],
    },
    { generate, query: vi.fn() }
  );
  expect(generate.mock.calls[0][2]).toContain("DOSYA VERİSİ");
  expect(generate.mock.calls[0][4].images).toEqual([
    { mimeType: "image/png", base64: "YWJj" },
  ]);
  expect(generate.mock.calls[1][4].images).toHaveLength(1);
});
it("uses bounded thinking for Gemini 2.5 Pro in planning and answer phases", async () => {
  const generate = vi
    .fn()
    .mockResolvedValueOnce('{"queries":[]}')
    .mockResolvedValueOnce("Yanıt");
  await answerAssistant(
    {
      ...base(),
      cfg: { ...cfg, provider: "gemini", modelId: "gemini-2.5-pro" },
    },
    { generate, query: vi.fn() }
  );
  expect(generate.mock.calls[0][3]).toBe(3072);
  expect(generate.mock.calls[0][4].thinkingBudget).toBe(512);
  expect(generate.mock.calls[1][3]).toBe(4096);
  expect(generate.mock.calls[1][4].thinkingBudget).toBe(1024);
});
it("accepts read-only growth queries and only exact marketing source links", () => {
  const id="10000000-0000-4000-8000-000000000001";
  expect(parseAssistantPlan(JSON.stringify({queries:[{tool:"growth_status",siteId:id,limit:2}]}))).toEqual([{tool:"growth_status",siteId:id,limit:2}]);
  expect(()=>parseAssistantPlan(JSON.stringify({queries:[{tool:"growth_status",publicationStatus:"published"}]}))).toThrow();
  const links=["/dashboard/assistant/marketing",`/dashboard/assistant/marketing?siteId=${id}`,`/dashboard/assistant/marketing?siteId=${id}&next=https://evil.example`,"/dashboard/assistant/marketing?siteId=oops","https://evil.example"];
  expect(safeAssistantSources([{tool:"growth_status",observedAt:"",data:{},sources:links.map(href=>({label:"Pazarlama",href}))}]).map(s=>s.href)).toEqual(links.slice(0,2));
});

it("falls back to the next model inside the same reservation and keeps using it for the rest of the turn", async () => {
  const free = { ...cfg, provider: "openai_compat" as const, modelId: "free", baseUrl: "https://free/v1" };
  const paid = { ...cfg, modelId: "paid" };
  const input = { ...base(), cfg: free, rates: { input: 0, output: 0 }, fallbacks: [{ cfg: paid, rates: { input: 1, output: 2 } }] };
  const generate = vi.fn().mockImplementation(async (c, _sys, _user, max, opts) => {
    if (c.modelId === "free") throw new Error("429 quota");
    await opts.onUsage({ inputTokens: 100, outputTokens: 50 });
    return opts.json ? '{"queries":[]}' : "cevap";
  });
  const out = await answerAssistant(input, { generate, query: vi.fn() });
  expect(out.answer).toBe("cevap");
  expect(generate.mock.calls.map((c) => c[0].modelId)).toEqual(["free", "paid", "paid"]);
  expect(generate.mock.calls[0][3]).toBe(8192); // ücretsiz (OpenAI uyumlu) modelde geniş çıktı payı
  expect(input.beforeCall).toHaveBeenCalledTimes(2); // başarısız deneme yeni rezervasyon açmaz
  expect(input.onUsage).toHaveBeenCalledWith({ inputTokens: 100, outputTokens: 50, costUsd: 0.0002 });
});
it("surfaces the last error when every model in the chain fails", async () => {
  const input = { ...base(), fallbacks: [{ cfg: { ...cfg, modelId: "b" }, rates: null }] };
  const generate = vi.fn().mockRejectedValue(new Error("down"));
  await expect(answerAssistant(input, { generate, query: vi.fn() })).rejects.toThrow("down");
  expect(generate).toHaveBeenCalledTimes(2);
});
