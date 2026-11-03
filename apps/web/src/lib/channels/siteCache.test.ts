import { beforeEach, describe, expect, it, vi } from "vitest";

// Bellek-içi sahte Redis (yalnız siteCache'in kullandığı komutlar).
const store = new Map<string, string>();
const hashes = new Map<string, Map<string, string>>();
const fake = {
  status: "ready" as string,
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: string) => { store.set(k, v); return "OK"; },
  hget: async (k: string, f: string) => hashes.get(k)?.get(f) ?? null,
  hgetall: async (k: string) => Object.fromEntries(hashes.get(k) ?? []),
  connect: async () => {},
  pipeline() {
    const ops: (() => unknown)[] = [];
    const p = {
      incr(k: string) { ops.push(() => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, String(n)); return n; }); return p; },
      pexpire() { ops.push(() => 1); return p; },
      hset(k: string, f: string, v: string) { ops.push(() => { if (!hashes.has(k)) hashes.set(k, new Map()); hashes.get(k)!.set(f, v); return 1; }); return p; },
      async exec() { return ops.map((op) => [null, op()]); },
    };
    return p;
  },
};
vi.mock("../feeds/queue", () => ({ connection: fake }));

const { siteCacheRead, bumpSiteCache, bumpSiteCacheForWrite, readSiteCacheMeta } = await import("./siteCache");

const scope = { tid: "t1", channelId: "c1", storeUrl: "https://shop.example.com/" };

beforeEach(() => { store.clear(); hashes.clear(); fake.status = "ready"; });

describe("siteCacheRead", () => {
  it("ilk okuma canlı çeker ve önbelleğe yazar; ikincisi önbellekten gelir", async () => {
    const load = vi.fn(async () => ({ ok: true, value: [1, 2, 3], count: 3 }));
    const a = await siteCacheRead(scope, "categories", "all", load);
    expect(a).toMatchObject({ ok: true, value: [1, 2, 3], cached: false });
    const b = await siteCacheRead(scope, "categories", "all", load);
    expect(b).toMatchObject({ ok: true, value: [1, 2, 3], cached: true });
    expect(load).toHaveBeenCalledTimes(1);
    const meta = await readSiteCacheMeta("t1", "c1");
    expect(meta.categories?.count).toBe(3);
  });

  it("başka kiracı aynı kanal kimliğiyle bile önbelleği paylaşmaz", async () => {
    await siteCacheRead(scope, "categories", "all", async () => ({ ok: true, value: ["A"] }));
    const other = await siteCacheRead({ ...scope, tid: "t2" }, "categories", "all", async () => ({ ok: true, value: ["B"] }));
    expect(other).toMatchObject({ value: ["B"], cached: false });
  });

  it("siteye yazma (nesil++) sonrası okuma canlıya gider", async () => {
    let n = 0;
    const load = async () => ({ ok: true, value: ++n });
    await siteCacheRead(scope, "categories", "all", load);
    await bumpSiteCacheForWrite(scope.storeUrl, "wc", "/products/categories", "POST");
    const r = await siteCacheRead(scope, "categories", "all", load);
    expect(r).toMatchObject({ value: 2, cached: false });
    // İlgisiz yazma (ürün) kategorileri bayatlatmaz.
    await bumpSiteCacheForWrite(scope.storeUrl, "wc", "/products/5", "PUT");
    expect(await siteCacheRead(scope, "categories", "all", load)).toMatchObject({ value: 2, cached: true });
  });

  it("nesil, çekim SIRASINDA artarsa sonuç eski nesle yazılır (bayat veri sonraki okumaya sızmaz)", async () => {
    let n = 0;
    const slow = async () => { n++; if (n === 1) await bumpSiteCache(scope.storeUrl, ["pages"]); return { ok: true, value: n }; };
    await siteCacheRead(scope, "pages", "all", slow); // çekim sürerken yazma oldu
    const r = await siteCacheRead(scope, "pages", "all", slow);
    expect(r).toMatchObject({ value: 2, cached: false });
  });

  it("fresh=true canlı çeker, nesli artırır → diğer varyantlar da bayatlar", async () => {
    let n = 0;
    const load = async () => ({ ok: true, value: ++n });
    await siteCacheRead(scope, "products", "p1", load);
    await siteCacheRead(scope, "products", "p2", load);
    const f = await siteCacheRead(scope, "products", "p1", load, { fresh: true });
    expect(f).toMatchObject({ value: 3, cached: false });
    expect(await siteCacheRead(scope, "products", "p1", load)).toMatchObject({ value: 3, cached: true });
    expect(await siteCacheRead(scope, "products", "p2", load)).toMatchObject({ value: 4, cached: false });
  });

  it("hatalı canlı yanıt önbelleğe alınmaz; fresh hata verirse eski önbellek korunur", async () => {
    await siteCacheRead(scope, "brands", "all", async () => ({ ok: true, value: ["eski"] }));
    const bad = await siteCacheRead(scope, "brands", "all", async () => ({ ok: false, error: "HTTP 500" }), { fresh: true });
    expect(bad).toEqual({ ok: false, error: "HTTP 500" });
    expect(await siteCacheRead(scope, "brands", "all", async () => ({ ok: true, value: ["yeni"] }))).toMatchObject({ value: ["eski"], cached: true });
    const meta = await readSiteCacheMeta("t1", "c1");
    expect(meta.brands?.err).toBe("HTTP 500");
    expect(meta.brands?.at).toBeTypeOf("number"); // son başarılı çekim zamanı korunur
  });

  it("Redis hazır değilse her şey canlıya düşer (önbellek işlevi bozmaz)", async () => {
    fake.status = "end";
    const load = vi.fn(async () => ({ ok: true, value: "x" }));
    expect(await siteCacheRead(scope, "posts", "all", load)).toMatchObject({ ok: true, value: "x", cached: false });
    expect(await siteCacheRead(scope, "posts", "all", load)).toMatchObject({ cached: false });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("varyant metni değerde saklanır (özet çakışmasında yanlış veri dönmez)", async () => {
    await siteCacheRead(scope, "orders", "A", async () => ({ ok: true, value: "a" }));
    // Aynı özet anahtarına farklı varyant yazılmış gibi: kaydı elle bozalım.
    for (const [k, v] of store) if (k.startsWith("site-cache:")) store.set(k, v.replace('"v":"A"', '"v":"B"'));
    expect(await siteCacheRead(scope, "orders", "A", async () => ({ ok: true, value: "taze" }))).toMatchObject({ value: "taze", cached: false });
  });
});
