import { describe, expect, it, vi } from "vitest";
const vst = vi.hoisted(() => vi.fn());
vi.mock("../woo/client", () => ({ vstRequest: vst }));
import { isActiveBundle, pushBundlePrices } from "./bundleSync";

const bundle = { enabled: true, heading: "Çok al az öde", tiers: [{ qty: 2, discType: "pct", discVal: 10, badge: "", gift: 0 }, { qty: 5, discType: "pct", discVal: 20, badge: "En İyi Fiyat", gift: 0 }] };
const cred = { storeUrl: "https://x.test" } as never;

describe("adet paketi yeniden gönderimi", () => {
  it("yalnız etkin ve kademeli paket sayılır", () => {
    expect(isActiveBundle(bundle)).toBe(true);
    expect(isActiveBundle({ ...bundle, enabled: false })).toBe(false);
    expect(isActiveBundle({ ...bundle, tiers: [] })).toBe(false);
    expect(isActiveBundle(null)).toBe(false);
  });
  it("YENİ birim fiyattan çözülmüş mutlak fiyatlarla gönderir", async () => {
    vst.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    expect(await pushBundlePrices(cred, 42, bundle, 120, 1)).toBe("ok");
    const [, path, init] = vst.mock.calls[0];
    expect(path).toBe("/products/42/bundle");
    const body = JSON.parse(init.body);
    expect(body.bundle.tiers.map((t: { qty: number; price: number; compare: number }) => [t.qty, t.price, t.compare])).toEqual([[2, 216, 240], [5, 480, 600]]);
  });
  it("eklenti yoksa sessiz atlar; hata başarısız sayılır; paketsiz üründe istek atılmaz", async () => {
    vst.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect(await pushBundlePrices(cred, 1, bundle, 100, 1)).toBe("skipped");
    vst.mockResolvedValueOnce(new Response("", { status: 500 }));
    expect(await pushBundlePrices(cred, 1, bundle, 100, 1)).toBe("failed");
    vst.mockClear();
    expect(await pushBundlePrices(cred, 1, null, 100, 1)).toBe("skipped");
    expect(vst).not.toHaveBeenCalled();
  });
});
