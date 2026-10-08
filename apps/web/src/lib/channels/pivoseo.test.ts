import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ getChannel: vi.fn(), getChannelCredentials: vi.fn(), setChannelSettings: vi.fn() }));
const probe = vi.hoisted(() => vi.fn());
vi.mock("@velocity/db", () => db);
vi.mock("../woo/client", () => ({ probePivoseo: probe }));
import { restrictForPivoseo, pivoseoAllowedBySettings, pivoseoAllowedFields, forgetPivoseo, effectiveContentPolicy } from "./pivoseo";
import { PIVOSEO_ALL_FIELDS, PIVOSEO_SAFE_FIELDS } from "./pivoseoFields";

describe("restrictForPivoseo", () => {
  it("kısıt yoksa alanlara dokunmaz", () => {
    expect(restrictForPivoseo(null, null)).toBeNull();
    expect(restrictForPivoseo(["name", "price"], null)).toEqual(["name", "price"]);
  });
  it("null (hepsi) yalnız izinli alanlara iner", () => {
    expect(restrictForPivoseo(null, ["price", "name"])).toEqual(["price", "name"]);
  });
  it("seçili yayın alanlarıyla izinli alanların kesişimi; izinli ama yayında seçilmemiş alan eklenmez", () => {
    expect(restrictForPivoseo(["name", "longDescription", "price"], ["price", "stock", "longDescription"])).toEqual(["longDescription", "price"]);
  });
});

describe("pivoseoAllowedBySettings", () => {
  it("PivoSEO yoksa ya da varsayılan (alan listesi yok) → kısıt yok", () => {
    expect(pivoseoAllowedBySettings({})).toBeNull();
    expect(pivoseoAllowedBySettings({ pivoseo: { detected: true } })).toBeNull();
    expect(pivoseoAllowedBySettings({ pivoseo: { detected: false, fields: ["price"] } })).toBeNull();
  });
  it("seçili alanlar uygulanır; tüm alanlar seçiliyse kısıt yok", () => {
    expect(pivoseoAllowedBySettings({ pivoseo: { detected: true, fields: ["price", "stock"] } })).toEqual(["price", "stock"]);
    expect(pivoseoAllowedBySettings({ pivoseo: { detected: true, fields: [...PIVOSEO_ALL_FIELDS] } })).toBeNull();
    expect(pivoseoAllowedBySettings({ pivoseo: { detected: true, fields: [] } })).toEqual([]);
  });
  it("eski allowContent=false ayarı → yalnız ticari alanlar", () => {
    expect(pivoseoAllowedBySettings({ pivoseo: { detected: true, allowContent: false } })).toEqual(PIVOSEO_SAFE_FIELDS);
  });
});

describe("pivoseoAllowedFields", () => {
  beforeEach(() => { vi.clearAllMocks(); forgetPivoseo("t", "c"); db.getChannelCredentials.mockResolvedValue({ storeUrl: "https://x.test" }); db.setChannelSettings.mockResolvedValue(undefined); });
  const channel = (pivoseo?: object) => ({ type: "woocommerce", settings: pivoseo ? { pivoseo } : {} });

  it("hiç kontrol edilmemişse siteyi yoklar, sonucu kaydeder ve seçimi uygular", async () => {
    db.getChannel.mockResolvedValue(channel({ fields: ["price"] }));
    probe.mockResolvedValue(true);
    expect(await pivoseoAllowedFields("t", "c")).toEqual(["price"]);
    expect(db.setChannelSettings).toHaveBeenCalledWith("t", "c", { pivoseo: expect.objectContaining({ detected: true }) });
  });
  it("taze sonuç varsa siteyi yoklamaz", async () => {
    db.getChannel.mockResolvedValue(channel({ detected: true, fields: ["price"], checkedAt: new Date().toISOString() }));
    expect(await pivoseoAllowedFields("t", "c")).toEqual(["price"]);
    expect(probe).not.toHaveBeenCalled();
  });
  it("yoklama belirsizse eski tespit korunur (kısıt düşmez)", async () => {
    db.getChannel.mockResolvedValue(channel({ detected: true, fields: ["stock"], checkedAt: "2020-01-01T00:00:00Z" }));
    probe.mockResolvedValue(null);
    expect(await pivoseoAllowedFields("t", "c")).toEqual(["stock"]);
    expect(db.setChannelSettings).not.toHaveBeenCalled();
  });
  it("WooCommerce olmayan kanal kısıtlanmaz", async () => {
    db.getChannel.mockResolvedValue({ type: "smartstore", settings: { pivoseo: { detected: true, fields: [] } } });
    expect(await pivoseoAllowedFields("t", "c")).toBeNull();
    expect(probe).not.toHaveBeenCalled();
  });
});

describe("effectiveContentPolicy — ürün ayarı site ayarını ezer", () => {
  const site = (siteAllowed: string[] | null, detected = true) => ({ detected, siteAllowed });
  it("PivoSEO yoksa kısıt da işaret de yok", () => {
    expect(effectiveContentPolicy(site(null, false), "pivoseo")).toEqual({ allowed: null, skipFlag: null });
  });
  it("varsayılan: pivoxml her şeyi yazar, PivoSEO atlasın", () => {
    expect(effectiveContentPolicy(site(null), null)).toEqual({ allowed: null, skipFlag: "1" });
  });
  it("site PivoSEO'ya alan bırakmışsa ürün varsayılanı site ayarını izler", () => {
    expect(effectiveContentPolicy(site(["price", "stock"]), undefined)).toEqual({ allowed: ["price", "stock"], skipFlag: "" });
  });
  it("ürün 'pivoxml' → site kısıtına rağmen her şey + işaret", () => {
    expect(effectiveContentPolicy(site(["price"]), "pivoxml")).toEqual({ allowed: null, skipFlag: "1" });
  });
  it("ürün 'pivoseo' → site serbest olsa da yalnız ticari alanlar, işaret kaldırılır", () => {
    expect(effectiveContentPolicy(site(null), "pivoseo")).toEqual({ allowed: PIVOSEO_SAFE_FIELDS, skipFlag: "" });
  });
});
