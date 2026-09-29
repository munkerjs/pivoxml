import { describe, it, expect, vi } from "vitest";
vi.mock("@velocity/db", async () => ({
  executeAssistantQuery: vi.fn(),
  validateAssistantQuery: (
    await import("../../../../../packages/db/src/assistant-tools")
  ).validateAssistantQuery,
}));
vi.mock("../ai/generate", () => ({ generateText: vi.fn() }));
import {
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
    { queries: Array(4).fill({ tool: "overview" }) },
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
  const query = vi
    .fn()
    .mockResolvedValue({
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
  const query = vi
    .fn()
    .mockResolvedValue({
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
