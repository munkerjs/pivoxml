import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  plans: vi.fn(),
  templates: vi.fn(),
  channels: vi.fn(),
  feeds: vi.fn(),
  suppliers: vi.fn(),
  tenant: vi.fn(),
  module: vi.fn(),
  active: vi.fn(),
  settings: vi.fn(),
  model: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  resolve: vi.fn(),
  get: vi.fn(),
  approve: vi.fn(),
  dates: vi.fn(),
  filter: vi.fn(),
  estimate: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/tenant", () => ({ currentTenantId: mocks.tenant }));
vi.mock("@/lib/seo/content", () => ({
  buildSeoPrompt: vi.fn(),
  estimateSeoPlan: mocks.estimate,
}));
vi.mock("@/lib/seo/schedule", () => ({ seoDueDates: mocks.dates }));
vi.mock("@velocity/db", () => ({
  resolveAiRoute: async () => [],
  getSerpView: async () => ({ keySet: false, usedThisMonth: 0, monthlyLimit: 0 }),
  approveSeoPlan: mocks.approve,
  controlSeoPlan: vi.fn(),
  createSeoPlan: mocks.create,
  updateSeoDraftPlan: mocks.update,
  deleteSeoPlan: vi.fn(),
  getSeoPlan: mocks.get,
  listSeoPlans: mocks.plans,
  listSeoTemplates: mocks.templates,
  resolveSeoIdentifiers: vi.fn(),
  resolveSeoSelection: mocks.resolve,
  saveSeoTemplate: vi.fn(),
  selectSeoProducts: vi.fn(),
  getActiveAiConfigForTenant: mocks.active,
  getTenantAiSettings: mocks.settings,
  getAiModel: mocks.model,
  tenantHasModule: mocks.module,
  listChannelsPage: mocks.channels,
  listFeedsPage: mocks.feeds,
  listSuppliersPage: mocks.suppliers,
  validateSeoFilter: mocks.filter,
}));
import {
  seoApprove,
  seoApproveResult,
  seoPrepare,
  seoInitialData,
  type SeoEditorConfig,
} from "./actions";
const config: SeoEditorConfig = {
  selection: {
    mode: "explicit",
    filter: { kind: "group", op: "and", children: [] },
    includeIds: [],
    excludeIds: [],
  },
  fields: { metaTitle: "fill_empty" },
  useSupplierSource: true,
  method: "direct",
  prompt: { text: "Türkçe", version: 1 },
  budgetUsd: 10,
  schedule: {
    startAt: "2026-10-01T00:00:00Z",
    endAt: "2026-10-03T00:00:00Z",
    timezone: "Europe/Istanbul",
    workStartHour: 9,
    workEndHour: 18,
  },
  targetKeywords: [],
  internalLinks: [],
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({
    user: { id: "user", memberships: [{ tenantId: "tenant", role: "owner" }] },
  });
  mocks.tenant.mockResolvedValue("tenant");
  mocks.module.mockResolvedValue(true);
  mocks.active.mockResolvedValue({
    provider: "openai",
    modelId: "model",
    apiKey: "never expose",
  });
  mocks.settings.mockResolvedValue({ activeAiModelId: "catalog" });
  mocks.model.mockResolvedValue({
    provider: "openai",
    modelId: "model",
    isActive: true,
    inputCostPer1m: "1",
    outputCostPer1m: "2",
  });
});
describe("SEO server action sınırları", () => {
  it("yetkisiz oturumla plan oluşturmaz", async () => {
    mocks.module.mockResolvedValue(false);
    await expect(seoPrepare("Plan", config)).rejects.toThrow("modülleri");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("tedarikçi hesabını reddeder", async () => {
    mocks.auth.mockResolvedValue({
      user: {
        id: "user",
        memberships: [{ tenantId: "tenant", role: "supplier" }],
      },
    });
    await expect(seoPrepare("Plan", config)).rejects.toThrow("yetkili");
  });
  it("bozuk alan/mode yapılandırmasını reddeder", async () => {
    await expect(
      seoPrepare("Plan", {
        ...config,
        fields: { metaTitle: "unsafe" as never },
      })
    ).rejects.toThrow("modu");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("model veya eksik tarife için ücretli plan oluşturmaz", async () => {
    mocks.active.mockResolvedValue(null);
    await expect(seoPrepare("Plan", config)).rejects.toThrow("aktif model");
    mocks.active.mockResolvedValue({ provider: "openai", modelId: "model" });
    mocks.model.mockResolvedValue({
      provider: "openai",
      modelId: "model",
      isActive: true,
      inputCostPer1m: "",
      outputCostPer1m: "2",
    });
    await expect(seoPrepare("Plan", config)).rejects.toThrow("tarifesi");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("başka tenant veya eski plan sürümünü onaylamaz", async () => {
    mocks.get.mockResolvedValue(null);
    await expect(seoApprove("foreign", 1)).rejects.toThrow("bulunamadı");
    expect(mocks.get).toHaveBeenCalledWith("tenant", "foreign");
    mocks.get.mockResolvedValue({ plan: { version: 2 } });
    await expect(seoApprove("stale", 1)).rejects.toThrow("güncel");
    expect(mocks.approve).not.toHaveBeenCalled();
  });
  it("tarife veya model değişince eski özeti onaylamaz", async () => {
    const frozen = {
      ...config,
      model: {
        provider: "openai",
        model: "model",
        inputUsdPerMillion: 1,
        outputUsdPerMillion: 2,
        maxOutputTokens: 4096,
        capturedAt: "2026-09-18T00:00:00Z",
      },
    };
    mocks.get.mockResolvedValue({
      plan: {
        version: 1,
        config: frozen,
        selection: { products: [], total: 1 },
      },
    });
    mocks.model.mockResolvedValue({
      provider: "openai",
      modelId: "model",
      isActive: true,
      inputCostPer1m: "3",
      outputCostPer1m: "2",
    });
    await expect(seoApprove("plan", 1)).rejects.toThrow("tarife değişti");
    expect(mocks.approve).not.toHaveBeenCalled();
  });
  it("özet onayında üst tahmini bütçe tavanıyla karşılaştırır", async () => {
    const frozen = {
      ...config,
      model: {
        provider: "openai",
        model: "model",
        inputUsdPerMillion: 1,
        outputUsdPerMillion: 2,
        maxOutputTokens: 4096,
        capturedAt: "2026-09-18T00:00:00Z",
      },
    };
    mocks.get.mockResolvedValue({
      plan: {
        version: 1,
        config: frozen,
        selection: { products: [], total: 1 },
      },
    });
    mocks.estimate.mockReturnValue({ upperUsd: 11 });
    await expect(seoApprove("plan", 1)).rejects.toThrow("Bütçe tavanı");
    expect(mocks.approve).not.toHaveBeenCalled();
  });
});

it("loads all tenant option pages and sends only names and ids to the client", async () => {
  mocks.plans.mockResolvedValue({ rows: [], total: 0 });
  mocks.templates.mockResolvedValue([]);
  for (const list of [mocks.channels, mocks.feeds, mocks.suppliers]) {
    list.mockImplementation(async (_tenant, query) => ({
      total: 101,
      rows: Array.from({ length: query.pageIndex === 0 ? 100 : 1 }, (_, i) => ({
        id: String(query.pageIndex * 100 + i),
        name: `Ad ${query.pageIndex * 100 + i}`,
        credentials: "secret",
      })),
    }));
  }
  const result = await seoInitialData();
  for (const list of [mocks.channels, mocks.feeds, mocks.suppliers]) {
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith("tenant", {
      pageIndex: 1,
      pageSize: 100,
      sort: { id: "name", desc: false },
    });
  }
  for (const options of Object.values(result.filterOptions)) {
    expect(options).toHaveLength(101);
    expect(options[100]).toEqual({ id: "100", name: "Ad 100" });
  }
  expect(JSON.stringify(result)).not.toContain("secret");
});

it("invalid internal link never increments a saved draft version", async () => {
  const products = [
    {
      targets: [
        {
          type: "woocommerce",
          contentEnabled: true,
          storeUrl: "https://shop.example",
          settings: { url: "https://shop.example" },
        },
      ],
    },
  ];
  mocks.resolve.mockResolvedValue({ products, total: 1 });
  mocks.update.mockResolvedValue({ selection: { products }, config });
  await expect(
    seoPrepare(
      "Plan",
      { ...config, internalLinks: ["https://other.example/page"] },
      { id: "draft", version: 1 }
    )
  ).rejects.toThrow();
  expect(mocks.update).not.toHaveBeenCalled();
});

it("freezes the default prompt before estimating an empty-prompt draft", async () => {
  const { DEFAULT_SEO_PROMPT } = await import("../../../../lib/seo/prompt");
  mocks.create.mockImplementation(async (_tenant, input) => ({
    id: "plan",
    version: 1,
    config: input.config,
    selection: { products: [], total: 0 },
  }));
  mocks.estimate.mockReturnValue({ upperUsd: 0 });
  const result = await seoPrepare("Hazır talimat", {
    ...config,
    prompt: { text: "  ", templateId: "stale", version: 8 },
  });
  expect(result.plan.config.prompt).toEqual({
    text: DEFAULT_SEO_PROMPT,
    version: 1,
  });
  expect(mocks.estimate.mock.calls[0][1].prompt.text).toBe(DEFAULT_SEO_PROMPT);
});

it("returns an actionable approval conflict instead of throwing a production-masked error", async () => {
  mocks.get.mockResolvedValue(null);
  expect(await seoApproveResult("plan", 1)).toEqual({
    ok: false,
    error:
      "Plan bulunamadı veya özet güncel değil. Güncel planı listeden tekrar açın.",
    refreshSummary: false,
    returnToList: true,
  });
});
it("never returns internal database errors to the browser", async () => {
  mocks.get.mockRejectedValue(new Error("postgres secret connection data"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const result = await seoApproveResult("plan", 1);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(JSON.stringify(result)).toContain("Plan onaylanamadı");
  } finally {
    log.mockRestore();
  }
});

it("returns the actual scope conflict with summary recovery and no successful approval", async () => {
  mocks.get.mockResolvedValue({
    plan: {
      version: 1,
      config: {
        ...config,
        model: {
          provider: "openai",
          model: "model",
          inputUsdPerMillion: 1,
          outputUsdPerMillion: 2,
          maxOutputTokens: 4096,
          capturedAt: "2026-09-18",
        },
      },
      selection: { products: [], total: 1 },
    },
  });
  mocks.estimate.mockReturnValue({ upperUsd: 1 });
  mocks.approve.mockRejectedValue(
    new Error("Ürün veya yayın kapsamı değişti; yeni önizleme oluşturun")
  );
  expect(await seoApproveResult("plan", 1)).toEqual({
    ok: false,
    error: "Ürün veya yayın kapsamı değişti; yeni önizleme oluşturun",
    refreshSummary: true,
  });
});
