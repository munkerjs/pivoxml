import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ getChannel: vi.fn(), getChannelCredentials: vi.fn(), setChannelSettings: vi.fn() }));
const probe = vi.hoisted(() => vi.fn());
vi.mock("@velocity/db", () => db);
vi.mock("../woo/client", () => ({ probePivoseo: probe }));
import { restrictForPivoseo, pivoseoLockedBySettings, isPivoseoLocked, forgetPivoseo } from "./pivoseo";

describe("restrictForPivoseo", () => {
  it("kilitsizken alanlara dokunmaz", () => {
    expect(restrictForPivoseo(null, false)).toBeNull();
    expect(restrictForPivoseo(["name", "price"], false)).toEqual(["name", "price"]);
  });
  it("kilitliyken null (hepsi) yalnız ticari alanlara iner", () => {
    expect(restrictForPivoseo(null, true)).toEqual(["price", "stock", "dimensions", "weight"]);
  });
  it("kilitliyken içerik alanları düşer, seçilmemiş ticari alan eklenmez", () => {
    expect(restrictForPivoseo(["name", "longDescription", "metaTitle", "images", "price"], true)).toEqual(["price"]);
  });
});

describe("pivoseoLockedBySettings", () => {
  it("varsayılan izinli; yalnız tespit + izin AÇIKÇA kapalı → kilitli", () => {
    expect(pivoseoLockedBySettings({ pivoseo: { detected: true } })).toBe(false);
    expect(pivoseoLockedBySettings({ pivoseo: { detected: true, allowContent: false } })).toBe(true);
    expect(pivoseoLockedBySettings({ pivoseo: { detected: false, allowContent: false } })).toBe(false);
    expect(pivoseoLockedBySettings({ pivoseo: { detected: true, allowContent: true } })).toBe(false);
    expect(pivoseoLockedBySettings({ pivoseo: { detected: false } })).toBe(false);
    expect(pivoseoLockedBySettings({})).toBe(false);
  });
});

describe("isPivoseoLocked", () => {
  beforeEach(() => { vi.clearAllMocks(); forgetPivoseo("t", "c"); db.getChannelCredentials.mockResolvedValue({ storeUrl: "https://x.test" }); db.setChannelSettings.mockResolvedValue(undefined); });
  const channel = (pivoseo?: object) => ({ type: "woocommerce", settings: pivoseo ? { pivoseo } : {} });

  it("hiç kontrol edilmemişse siteyi yoklar ve sonucu kaydeder", async () => {
    db.getChannel.mockResolvedValue(channel({ allowContent: false }));
    probe.mockResolvedValue(true);
    expect(await isPivoseoLocked("t", "c")).toBe(true);
    expect(db.setChannelSettings).toHaveBeenCalledWith("t", "c", { pivoseo: expect.objectContaining({ detected: true }) });
  });
  it("taze sonuç varsa siteyi yoklamaz; izin verilmişse kilitsiz", async () => {
    db.getChannel.mockResolvedValue(channel({ detected: true, allowContent: true, checkedAt: new Date().toISOString() }));
    expect(await isPivoseoLocked("t", "c")).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });
  it("yoklama belirsizse eski tespit korunur (kilit düşmez)", async () => {
    db.getChannel.mockResolvedValue(channel({ detected: true, allowContent: false, checkedAt: "2020-01-01T00:00:00Z" }));
    probe.mockResolvedValue(null);
    expect(await isPivoseoLocked("t", "c")).toBe(true);
    expect(db.setChannelSettings).not.toHaveBeenCalled();
  });
  it("WooCommerce olmayan kanal kilitlenmez", async () => {
    db.getChannel.mockResolvedValue({ type: "smartstore", settings: {} });
    expect(await isPivoseoLocked("t", "c")).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });
});
