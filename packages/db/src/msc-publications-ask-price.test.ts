import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const captured = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("./client", () => ({
  withTenant: async (_tenant: string, callback: (tx: unknown) => unknown) => callback({
    update: () => ({ set: (value: unknown) => { captured.set(value); return { where: async () => {} }; } }),
  }),
  getDb: vi.fn(),
}));
import { bumpPublicationSyncAttempt } from "./msc-publications";
describe("ask price mismatch retry", () => {
  it("persists a metadata retry independently of synchronized numeric prices", async () => {
    await bumpPublicationSyncAttempt("tenant", "pub", { ensurePending: true, pendingField: "askPriceWhenOutOfStock" });
    const update = captured.set.mock.calls.at(-1)![0];
    expect(update.pendingFields).toBeDefined();
    const query = new PgDialect().sqlToQuery(update.pendingFields);
    expect(query.sql).toContain("pending_fields");
    expect(query.params).toContain('["askPriceWhenOutOfStock"]');
  });
});
