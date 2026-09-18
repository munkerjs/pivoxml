import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ previous: false, execute: vi.fn(), update: vi.fn(), lock: vi.fn() }));
vi.mock("./client", () => ({
  withTenant: async (_tenant: string, callback: (tx: unknown) => unknown) => callback({
    select: () => ({ from: () => ({ where: () => ({ for: async (mode: string) => { db.lock(mode); return [{ askPriceWhenOutOfStock: db.previous }]; } }) }) }),
    update: () => ({ set: (value: unknown) => ({ where: async () => { db.update(value); } }) }),
    execute: db.execute,
  }),
  getDb: vi.fn(),
}));
import { updateMasterStockCard } from "./msc";
describe("ask price publication invalidation", () => {
  beforeEach(() => { vi.clearAllMocks(); db.previous = false; });
  it("does not require a plugin on ordinary edits with the default false flag", async () => {
    await updateMasterStockCard("tenant", "msc", { name: "Changed", askPriceWhenOutOfStock: false });
    expect(db.update).toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });
  it.each([[false, true], [true, false]])("marks publications for a %s to %s change", async (previous, next) => {
    db.previous = previous;
    await updateMasterStockCard("tenant", "msc", { askPriceWhenOutOfStock: next });
    expect(db.lock).toHaveBeenCalledWith("update");
    expect(db.execute).toHaveBeenCalledTimes(1);
  });
  it("preserves an enabled preference without creating another metadata update", async () => {
    db.previous = true;
    await updateMasterStockCard("tenant", "msc", { askPriceWhenOutOfStock: true });
    expect(db.execute).not.toHaveBeenCalled();
  });
});
