import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { product, config } from "./testFixtures";
import type { SeoItemRecord, SeoPlanRecord } from "@velocity/db";
const state = vi.hoisted(() => ({
  item: null as unknown as SeoItemRecord,
  plan: null as unknown as SeoPlanRecord,
  calls: new Set<string>(),
  generate: vi.fn(),
  sync: vi.fn(),
  save: vi.fn(),
  settle: vi.fn(),
  route: vi.fn(),
}));
vi.mock("@velocity/db", () => ({
  resolveAiRoute: (...a: unknown[]) => state.route(...a),
  claimSeoItem: async () => {
    if (
      state.plan.status !== "running" ||
      ["completed", "failed", "review", "unknown", "skipped"].includes(
        state.item.stage
      )
    )
      return null;
    state.item.leaseToken = "lease";
    return {
      item: structuredClone(state.item),
      plan: structuredClone(state.plan),
    };
  },
  getSeoItem: async () => ({ item: state.item, plan: state.plan }),
  updateSeoItem: async (
    _t: string,
    _id: string,
    lease: string,
    patch: object
  ) => {
    if (state.item.leaseToken !== lease) return null;
    Object.assign(state.item, patch);
    state.item.leaseToken = null;
    return state.item;
  },
  reserveSeoCall: async (_t: string, v: { key: string }) => {
    if (state.calls.has(v.key)) return null;
    state.calls.add(v.key);
    return { id: "call" };
  },
  settleSeoCall: state.settle,
  saveSeoItemContent: state.save,
  refreshSeoPlanProgress: async () => {},
  getActiveAiConfigForTenant: async () => ({
    provider: "openai",
    modelId: "test",
    apiKey: "fake",
  }),
}));
vi.mock("../ai/generate", () => ({
  generateText: state.generate,
  AiHttpError: class extends Error {
    constructor(m: string, public status: number, public retryAfterSec: number | null) { super(m); }
  },
}));
vi.mock("./sync", () => ({
  syncSeoTarget: state.sync,
  SeoSyncError: class extends Error {
    retryable = false;
  },
}));
import { runSeoItem } from "./engine";
beforeEach(() => {
  vi.resetAllMocks();
  state.route.mockResolvedValue([]);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-20T07:00:00Z"));
  state.calls.clear();
  state.plan = {
    id: "plan",
    status: "running",
    config,
  } as unknown as SeoPlanRecord;
  state.item = {
    id: "item",
    planId: "plan",
    mscId: "p",
    snapshot: structuredClone(product),
    stage: "pending",
    generated: null,
    analysis: null,
    leaseToken: null,
    targetResults: [],
    attempts: 0,
  } as unknown as SeoItemRecord;
  state.generate.mockImplementation(async (_c, _s, _u, _n, opts) => {
    await opts.onUsage({ inputTokens: 50, outputTokens: 100 });
    return JSON.stringify({
      conflicts: [],
      content: {
        longDescription: "<p>500 yaprak</p>",
        metaDescription:
          "Kraf A4 kâğıdı, günlük ofis baskılarında kullanabileceğiniz 500 yapraklık paketiyle belgeleriniz için tercih edebilirsiniz.",
      },
    });
  });
  state.save.mockImplementation(async () => {
    state.item.stage = "sync";
    return true;
  });
  state.sync.mockResolvedValue(undefined);
});
it("unpublished card completes without any site write and one AI charge", async () => {
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("save");
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("sync");
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("completed");
  expect(state.generate).toHaveBeenCalledTimes(1);
  expect(state.sync).not.toHaveBeenCalled();
});
it("site failure never regenerates saved content", async () => {
  state.item.snapshot.targets = [
    {
      publicationId: "pub",
      channelId: "c",
      channelName: "site",
      type: "woocommerce",
      wooProductId: 12,
      externalSku: null,
      settings: {},
      status: "published",
      contentEnabled: true,
    },
  ];
  state.sync.mockRejectedValue(new Error("HTTP403"));
  for (let i = 0; i < 4; i++) await runSeoItem("t", "item");
  expect(state.item.stage).toBe("failed");
  expect(state.generate).toHaveBeenCalledTimes(1);
  expect(state.item.generated).not.toBeNull();
});
it("uncertain paid call stops without automatic retry", async () => {
  state.generate.mockRejectedValue(new Error("timeout"));
  await runSeoItem("t", "item");
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("unknown");
  expect(state.generate).toHaveBeenCalledTimes(1);
  expect(state.settle).toHaveBeenCalledWith("t", "call", { status: "unknown" });
});
it("free routed model: quota error settles at zero cost and retries later with a new call key", async () => {
  const { AiHttpError } = await import("../ai/generate");
  state.plan.config = { ...config, model: { ...config.model, provider: "openai_compat", model: "free-m", ref: "conn1", inputUsdPerMillion: 0, outputUsdPerMillion: 0 } };
  state.route.mockResolvedValue([{ provider: "openai_compat", modelId: "free-m", ref: "conn1", apiKey: "k", tenantId: "t" }]);
  state.generate.mockRejectedValueOnce(new AiHttpError("groq 429: rate limit", 429, 30));
  await runSeoItem("t", "item");
  expect(state.settle).toHaveBeenCalledWith("t", "call", { status: "settled", actualUsd: 0, inputTokens: 0, outputTokens: 0 });
  expect(["pending", "generation"]).toContain(state.item.stage);
  expect(state.item.dueAt.getTime()).toBe(Date.now() + 30_000);
  vi.setSystemTime(new Date(Date.now() + 31_000));
  await runSeoItem("t", "item");
  expect(state.generate).toHaveBeenCalledTimes(2);
  expect(state.item.stage).toBe("save");
});
it("paid routed model removed from SEO route stops before calling", async () => {
  state.plan.config = { ...config, model: { ...config.model, ref: "conn-gone" } };
  state.route.mockResolvedValue([]);
  await runSeoItem("t", "item");
  expect(state.generate).not.toHaveBeenCalled();
  expect(state.item.stage).toBe("review");
});
it("source identity conflict routes to review before spending", async () => {
  state.item.snapshot.supplierSource = { brand: "Başka marka" };
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("review");
  expect(state.generate).not.toHaveBeenCalled();
});
it("paused plan does not make provider or site calls", async () => {
  state.plan.status = "paused";
  await runSeoItem("t", "item");
  expect(state.generate).not.toHaveBeenCalled();
  expect(state.sync).not.toHaveBeenCalled();
});
it("old reservation without output is not regenerated after restart", async () => {
  state.calls.add("item-generation");
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("unknown");
  expect(state.generate).not.toHaveBeenCalled();
});

afterEach(() => vi.useRealTimers());
it("outside working hours defers all paid/site stages", async () => {
  vi.setSystemTime(new Date("2026-09-20T22:00:00Z"));
  await runSeoItem("t", "item");
  expect(state.generate).not.toHaveBeenCalled();
  expect(state.item.stage).toBe("pending");
  expect(state.item.dueAt.toISOString()).toBe("2026-09-21T06:00:00.000Z");
});
it("pause during sync preserves retry budget", async () => {
  state.item.stage = "sync";
  state.item.generated = { longDescription: "ok" };
  state.item.snapshot.targets = [
    {
      publicationId: "pub",
      channelId: "c",
      channelName: "site",
      type: "woocommerce",
      wooProductId: 12,
      externalSku: null,
      settings: {},
      status: "published",
      contentEnabled: true,
    },
  ];
  state.item.targetResults = [
    { publicationId: "pub", status: "pending", attempts: 2 },
  ];
  state.sync.mockImplementation(async () => {
    state.plan.status = "paused";
    throw new Error("paused");
  });
  await runSeoItem("t", "item");
  expect(state.item.targetResults[0]).toEqual({
    publicationId: "pub",
    status: "pending",
    attempts: 2,
  });
});

it("permission-ineligible sites are skipped while paid local generation completes", async () => {
  state.item.snapshot.targets = [
    {
      publicationId: "pub",
      channelId: "c",
      channelName: "site",
      type: "woocommerce",
      wooProductId: 12,
      externalSku: null,
      settings: {},
      status: "published",
      contentEnabled: true,
      updateFields: ["longDescription"],
    },
  ];
  await runSeoItem("t", "item");
  await runSeoItem("t", "item");
  await runSeoItem("t", "item");
  expect(state.item.stage).toBe("completed");
  expect(state.item.targetResults).toEqual([
    expect.objectContaining({
      publicationId: "pub",
      status: "skipped",
      error: expect.stringContaining("metaDescription"),
    }),
  ]);
  expect(state.generate).toHaveBeenCalledTimes(1);
  expect(state.sync).not.toHaveBeenCalled();
});
