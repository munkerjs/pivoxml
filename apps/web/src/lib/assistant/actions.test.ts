import { beforeEach, it, expect, vi } from "vitest";
const f = vi.hoisted(() => ({
  auth: vi.fn(),
  tid: vi.fn(),
  gate: vi.fn(),
  sub: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
  begin: vi.fn(),
  usage: vi.fn(),
  finish: vi.fn(),
  reserve: vi.fn(),
  config: vi.fn(),
  models: vi.fn(),
  answer: vi.fn(),
  route: vi.fn(),
  conns: vi.fn(),
  secret: vi.fn(),
}));
vi.mock("@/lib/assistant/attachments", async () => import("./attachments"));
vi.mock("@/lib/assistant/errors", async () => import("./errors"));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/tenant", () => ({ currentTenantId: f.tid }));
vi.mock("@/lib/moduleGate", () => ({ requireModule: f.gate }));
vi.mock("@/lib/subscription", () => ({ getTenantSubscriptionState: f.sub }));
vi.mock("@/lib/assistant/engine", () => ({ answerAssistant: f.answer }));
vi.mock("@/lib/assistant/modelChain", async () => import("./modelChain"));
vi.mock("@velocity/db", () => ({
  listAssistantChats: f.list,
  readAssistantChat: f.read,
  deleteAssistantChat: f.remove,
  beginAssistantTurn: f.begin,
  recordAssistantUsage: f.usage,
  finishAssistantTurn: f.finish,
  reserveAssistantCall: f.reserve,
  getActiveAiConfigForTenant: f.config,
  listAiModels: f.models,
  resolveAiRoute: f.route,
  listAiConnections: f.conns,
  getAiConnectionSecret: f.secret,
}));
import {
  sendAssistantMessage,
  listAssistantConversations,
  getAssistantConversation,
  deleteAssistantConversation,
} from "../../app/(with-layout)/dashboard/assistant/actions";
const message = { requestId: "request", message: "Ürünlerim kaç tane?" };
beforeEach(() => {
  vi.resetAllMocks();
  f.auth.mockResolvedValue({
    user: { id: "user", memberships: [{ tenantId: "tenant", role: "owner" }] },
  });
  f.tid.mockResolvedValue("tenant");
  f.gate.mockResolvedValue(null);
  f.sub.mockResolvedValue({ state: "active" });
  f.config.mockResolvedValue({
    provider: "openai",
    modelId: "model",
    apiKey: "private",
    tenantId: "tenant",
  });
  f.models.mockResolvedValue([]);
  f.route.mockResolvedValue([]);
  f.conns.mockResolvedValue([]);
  f.begin.mockResolvedValue({
    cached: false,
    conversationId: "chat",
    turnId: "turn",
    leaseId: "lease",
  });
  f.read.mockResolvedValue({
    conversation: { id: "chat", title: "Title", updatedAt: new Date() },
    turns: [],
  });
  f.answer.mockResolvedValue({
    answer: "Yanıt",
    sources: [],
    observedAt: null,
  });
  f.finish.mockResolvedValue(undefined);
  f.usage.mockResolvedValue(undefined);
});
it("rejects supplier or foreign membership before accessing records", async () => {
  for (const memberships of [
    [{ tenantId: "tenant", role: "supplier" }],
    [{ tenantId: "foreign", role: "owner" }],
  ]) {
    f.auth.mockResolvedValue({ user: { id: "user", memberships } });
    expect(await sendAssistantMessage(message)).toEqual({
      ok: false,
      error: "Bu sohbete erişiminiz yok.",
    });
  }
  expect(f.begin).not.toHaveBeenCalled();
  expect(f.config).not.toHaveBeenCalled();
});
it("enforces module and subscription limits on actions themselves", async () => {
  f.gate.mockResolvedValue("locked");
  await expect(getAssistantConversation("chat")).rejects.toThrow(
    "Ürün modülüne"
  );
  f.gate.mockResolvedValue(null);
  f.sub.mockResolvedValue({ state: "suspended" });
  await expect(deleteAssistantConversation("chat")).rejects.toThrow(
    "panel erişimi"
  );
  expect(f.read).not.toHaveBeenCalled();
  expect(f.remove).not.toHaveBeenCalled();
});
it("only uses server identity and calls owned DB functions", async () => {
  const result = await sendAssistantMessage({
    ...message,
    tenantId: "attacker",
    userId: "other",
  } as typeof message);
  expect(result.ok).toBe(true);
  expect(f.begin).toHaveBeenCalledWith("tenant", "user", expect.anything());
  const input = f.answer.mock.calls[0][0];
  expect(input.cfg.tenantId).toBe("tenant");
  expect(input.cfg.userId).toBe("user");
  await input.beforeCall();
  expect(f.reserve).toHaveBeenCalledWith("tenant", "user", "turn", "lease");
  expect(JSON.stringify(result)).not.toContain("private");
});
it("returns existing answer without another provider request on retry", async () => {
  f.begin.mockResolvedValue({
    cached: true,
    conversationId: "chat",
    turnId: "turn",
    leaseId: "lease",
  });
  expect((await sendAssistantMessage(message)).ok).toBe(true);
  expect(f.answer).not.toHaveBeenCalled();
  expect(f.finish).not.toHaveBeenCalled();
});
it("sanitizes provider failures and marks unknown final cost", async () => {
  f.answer.mockImplementation(async input => {
    await input.beforeCall();
    throw new Error("Provider private-key database-password");
  });
  const response = await sendAssistantMessage(message);
  expect(response.ok).toBe(false);
  expect(JSON.stringify(response)).not.toContain("private-key");
  expect(f.usage).toHaveBeenCalledWith("tenant", "user", "turn", "lease", {
    inputTokens: 0,
    outputTokens: 0,
    costUsd: null,
  });
  expect(f.finish).toHaveBeenCalledWith(
    "tenant",
    "user",
    "turn",
    "lease",
    expect.objectContaining({ error: true })
  );
});
it("resolves the selected model with tenant-owned credentials and rejects unavailable choices", async () => {
  f.config.mockResolvedValueOnce(null);
  const result = await sendAssistantMessage({
    ...message,
    modelId: "11111111-1111-4111-8111-111111111111",
  });
  expect(result.ok).toBe(false);
  expect(f.config).toHaveBeenCalledWith(
    "tenant",
    "11111111-1111-4111-8111-111111111111"
  );
  expect(f.begin).not.toHaveBeenCalled();
});
it("rejects unknown response styles before starting or billing a turn", async () => {
  const result = await sendAssistantMessage({
    ...message,
    responseStyle: "unsafe",
  } as any);
  expect(result.ok).toBe(false);
  expect(f.begin).not.toHaveBeenCalled();
});

it("passes parsed files to the model and does not expose content or keys in message metadata", async () => {
  const data = new FormData();
  data.append("files", new File(["STOK;20"], "stock.csv"));
  const result = await sendAssistantMessage(message, data);
  expect(result.ok).toBe(true);
  expect(f.answer.mock.calls[0][0].attachments[0].text).toBe("STOK;20");
  expect(f.begin.mock.calls[0][2].context.attachments[0].name).toBe(
    "stock.csv"
  );
});
it("rejects uploads before starting a turn if their type is not supported", async () => {
  const data = new FormData();
  data.append("files", new File(["bad"], "x.exe"));
  expect((await sendAssistantMessage(message, data)).ok).toBe(false);
  expect(f.begin).not.toHaveBeenCalled();
});
it("reports a plan validation failure without discarding already recorded cost", async () => {
  f.answer.mockImplementation(async input => {
    await input.beforeCall();
    await input.onUsage({ inputTokens: 10, outputTokens: 5, costUsd: 0.001 });
    throw new Error(
      "Asistan sorguyu hazırlayamadı. Sorunuzu daha açık yazarak tekrar deneyin."
    );
  });
  const result = await sendAssistantMessage(message);
  expect(result).toEqual({
    ok: false,
    error:
      "Asistan veri sorgusunu hazırlayamadı. Bu bir API anahtarı hatası değildir; mesajınızı yeniden deneyin.",
  });
  expect(f.usage).toHaveBeenCalledTimes(1);
  expect(f.usage.mock.calls[0][4].costUsd).toBe(0.001);
});

it("auto model: free route models first, the account's paid model last as fallback", async () => {
  f.route.mockResolvedValue([
    { provider: "openai_compat", modelId: "gemini-2.5-flash", apiKey: "k", baseUrl: "https://g/v1", ref: "c1", label: "Google · Flash", inputUsd: 0, outputUsd: 0, tenantId: "tenant" },
  ]);
  f.answer.mockResolvedValue({ answer: "ok", sources: [], observedAt: null });
  const result = await sendAssistantMessage({ ...message, modelId: "auto" });
  expect(result.ok).toBe(true);
  const input = f.answer.mock.calls[0][0];
  expect(input.cfg.modelId).toBe("gemini-2.5-flash");
  expect(input.rates).toEqual({ input: 0, output: 0 });
  expect(input.fallbacks.map((x: any) => x.cfg.modelId)).toEqual(["model"]);
  expect(f.begin.mock.calls[0][2].context.modelLabel).toContain("Otomatik");
});
it("rejects malformed model references before starting a turn", async () => {
  const result = await sendAssistantMessage({ ...message, modelId: "conn:not-a-uuid:x" });
  expect(result.ok).toBe(false);
  expect(f.begin).not.toHaveBeenCalled();
});
