import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { validateAssistantQuery } from "@velocity/db";
import { signAssistantExport, verifyAssistantExport } from "./exportToken";
import { answerAssistant, safeAssistantSources } from "./engine";

const tid = "10000000-0000-4000-8000-000000000001";
const q = { tool: "export_products" as const, searchAny: ["kablo kanalı", "kasa"], salePriceBelow: 2000, publicationStatus: "published" as const };
beforeEach(() => { vi.stubEnv("AUTH_SECRET", "test-secret"); });
afterEach(() => { vi.unstubAllEnvs(); });

it("imzalı bağlantı doğrulanır; kurcalanmış ya da süresi dolmuş bağlantı reddedilir", () => {
  const token = signAssistantExport(tid, q)!;
  expect(verifyAssistantExport(token)).toEqual({ tenantId: tid, query: q });
  const [payload, sig] = token.split(".");
  const other = Buffer.from(JSON.stringify({ t: "20000000-0000-4000-8000-000000000002", q, e: Date.now() + 1e6 })).toString("base64url");
  expect(verifyAssistantExport(`${other}.${sig}`)).toBeNull();
  expect(verifyAssistantExport(`${payload}.x${sig.slice(1)}`)).toBeNull();
  expect(verifyAssistantExport(signAssistantExport(tid, q, Date.now() - 31 * 864e5)!)).toBeNull();
});

it("sır yoksa bağlantı üretilmez", () => {
  vi.stubEnv("AUTH_SECRET", ""); vi.stubEnv("NEXTAUTH_SECRET", "");
  expect(signAssistantExport(tid, q)).toBeNull();
});

it("export_products sonucu Excel indirme kaynağı alır ve kaynak süzgecinden geçer", async () => {
  const generate = vi.fn()
    .mockResolvedValueOnce(JSON.stringify({ queries: [q] }))
    .mockResolvedValueOnce('{"queries":[]}')
    .mockResolvedValue("Yanıt");
  const query = vi.fn().mockResolvedValue({ tool: "export_products", observedAt: new Date().toISOString(), data: { total: 3120, sample: [] }, sources: [] });
  const r = await answerAssistant({
    cfg: { provider: "anthropic", modelId: "m", apiKey: "k", tenantId: tid } as never,
    question: "hacimli ürünler", history: [], rates: null,
    beforeCall: vi.fn().mockResolvedValue(undefined), onUsage: vi.fn().mockResolvedValue(undefined),
  }, { generate, query });
  const link = r.sources.find((s) => s.href.startsWith("/api/assistant/export/"));
  expect(link?.label).toBe("Excel indir (3.120 ürün)");
  expect(verifyAssistantExport(link!.href.split("/").pop()!)?.query).toEqual(q);
  expect(safeAssistantSources([{ tool: "export_products", observedAt: "", data: null, sources: [{ label: "x", href: "/api/assistant/export/a.b/../c" }] }])).toEqual([]);
});

it("yeni filtreler doğrulanır", () => {
  expect(validateAssistantQuery({ tool: "catalog_insights", groupBy: "category", limit: 100 })).toBeTruthy();
  expect(() => validateAssistantQuery({ tool: "products", limit: 100 })).toThrow();
  expect(() => validateAssistantQuery({ tool: "export_products", searchAny: ["a"] })).toThrow();
  expect(() => validateAssistantQuery({ tool: "export_products", searchAny: Array(41).fill("kasa") })).toThrow();
  expect(() => validateAssistantQuery({ tool: "export_products", salePriceBelow: -1 })).toThrow();
  expect(() => validateAssistantQuery({ tool: "sites", weightAtLeast: 5 })).toThrow();
  expect(validateAssistantQuery({ tool: "export_products", weightAtLeast: 5, excludeAny: ["kasa fanı"] })).toBeTruthy();
});

it("orWeightAtLeast doğrulanır", () => {
  expect(validateAssistantQuery({ tool: "export_products", searchAny: ["kasa"], orWeightAtLeast: 5 })).toBeTruthy();
  expect(() => validateAssistantQuery({ tool: "export_products", orWeightAtLeast: "5" })).toThrow();
});
