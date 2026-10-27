import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const state = vi.hoisted(() => ({ row: {} as Record<string, any>, locked: false, conflict: null as any, insertRows: [{ id: "pub" }] as { id: string }[] }));
vi.mock("./client", () => ({
  getDb: vi.fn(),
  withTenant: async (_tenant: string, callback: (tx: unknown) => unknown) => callback({
    // values(): yayın upsert'i (onConflictDoUpdate) ya da düz await (manuel stok değişikliği audit kaydı).
    insert: () => ({ values: () => ({ onConflictDoUpdate: (options: unknown) => { state.conflict = options; return { returning: async () => state.insertRows }; }, then: (r: (v: unknown) => unknown) => r(undefined) }) }),
    select: () => {
      const w = { where: () => ({ for: async () => { state.locked = true; return [state.row]; }, limit: async () => [state.row] }) };
      return { from: () => ({ ...w, innerJoin: () => w }) };
    },
    update: () => ({ set: (patch: object) => ({ where: async () => { expect(state.locked).toBe(true); Object.assign(state.row, patch); } }) }),
  }),
}));
import { completePublicationSync, upsertPublication } from "./msc-publications";
const old = new Date("2026-09-01T00:00:00Z");
const fresh = new Date("2026-09-01T00:00:01Z");
beforeEach(() => { state.locked = false; state.conflict = null; state.insertRows = [{ id: "pub" }]; state.row = { pendingAt: old, pendingFields: ["name"], lastSyncedPrice: "100", lastSyncedStock: 20, syncAttempts: 3 }; });
describe("publication remote-write completion", () => {
  it("invalidates all cached values when an old unverified write completes", async () => {
    state.row.pendingAt = null;
    state.row.lastSyncedStock = 19;
    await completePublicationSync("tenant", "pub", old, null, null, { keepPending: true });
    expect(state.row.pendingAt).toBeInstanceOf(Date);
    expect(state.row.lastSyncedStock).toBeNull();
    expect(state.row.lastSyncedPrice).toBeNull();
  });
  it("atomically acknowledges the matching marker", async () => {
    await completePublicationSync("tenant", "pub", old, 101, 19);
    expect(state.row).toMatchObject({ pendingAt: null, pendingFields: null, lastSyncedPrice: "101.00", lastSyncedStock: 19, syncAttempts: 0 });
  });
  it.each([fresh, null])("requeues a stale writer even when a newer writer already cleared its marker (%s)", async pendingAt => {
    state.row.pendingAt = pendingAt;
    state.row.lastSyncedStock = 19;
    await completePublicationSync("tenant", "pub", old, null, 20);
    expect(state.row.pendingAt).toBeInstanceOf(Date);
    if (pendingAt) expect(state.row.pendingAt.getTime()).toBeGreaterThan(pendingAt.getTime());
    expect(state.row.lastSyncedStock).toBeNull();
    expect(state.row.lastSyncedPrice).toBeNull();
    expect(state.row.pendingFields).toEqual(["name"]);
  });
  it("cannot acknowledge an ambiguous null marker after an intervening order and sync", async () => {
    state.row.pendingAt = null;
    await completePublicationSync("tenant", "pub", null, 100, 20);
    expect(state.row.pendingAt).toBeInstanceOf(Date);
    expect(state.row.lastSyncedPrice).toBeNull();
    expect(state.row.lastSyncedStock).toBeNull();
  });
  it("invalidates the newer in-flight completion token after detecting an old writer", async () => {
    state.row.pendingAt = fresh;
    await completePublicationSync("tenant", "pub", old, null, 20);
    const retryToken = state.row.pendingAt;
    await completePublicationSync("tenant", "pub", fresh, null, 19);
    expect(state.row.pendingAt.getTime()).toBeGreaterThan(retryToken.getTime());
    expect(state.row.lastSyncedStock).toBeNull();
  });
  it("retains a matching marker and observed values for a remote mismatch", async () => {
    await completePublicationSync("tenant", "pub", old, null, 20, { keepPending: true });
    expect(state.row.pendingAt).toEqual(old);
    expect(state.row.lastSyncedStock).toBe(20);
  });
});


describe("manual stock settings validation", () => {
  it("conditions edits on the stock shown in the editor", async () => {
    await upsertPublication("tenant", { mscId: "msc", channelId: "site", manualStock: 30, expectedManualStock: 20 });
    const query = new PgDialect().sqlToQuery(state.conflict.setWhere);
    expect(query.sql).toContain('"manual_stock"');
    expect(query.params).toEqual([20]);
  });
  it("surfaces stale-stock conflicts", async () => {
    state.insertRows = [];
    await expect(upsertPublication("tenant", { mscId: "msc", channelId: "site", manualStock: 30, expectedManualStock: 20 })).rejects.toThrow("Sayfayı yenileyip");
  });
  it("preserves stock when a settings-only request omits manualStock", async () => {
    await upsertPublication("tenant", { mscId: "msc", channelId: "site", featured: true });
    expect(state.conflict.set).not.toHaveProperty("manualStock");
    expect(state.conflict.setWhere).toBeUndefined();
  });
  it.each([-1, 1.5, NaN, Infinity])("rejects invalid manual stock %s", async manualStock => {
    await expect(upsertPublication("tenant", { mscId: "msc", channelId: "site", manualStock })).rejects.toThrow("Manuel stok");
  });
});
