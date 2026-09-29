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
}));
vi.mock("@/auth", () => ({ auth: f.auth }));
vi.mock("@/lib/tenant", () => ({ currentTenantId: f.tid }));
vi.mock("@/lib/moduleGate", () => ({ requireModule: f.gate }));
vi.mock("@/lib/subscription", () => ({ getTenantSubscriptionState: f.sub }));
vi.mock("@/lib/assistant/engine", () => ({ answerAssistant: f.answer }));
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
  f.answer.mockRejectedValue(
    new Error("Provider private-key database-password")
  );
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
