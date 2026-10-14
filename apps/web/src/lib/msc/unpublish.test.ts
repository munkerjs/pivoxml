import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  channel: { type: "woocommerce" },
  publication: { id: "pub", wooProductId: 123, mediaIds: [456], status: "published" },
  woo: vi.fn(), wp: vi.fn(), smart: vi.fn(), save: vi.fn(), log: vi.fn(),
}));
vi.mock("@velocity/db", () => ({
  getChannelCredentials: async () => fake.channel,
  getPublication: async () => fake.publication,
  setPublicationResult: fake.save,
  insertSyncLogs: fake.log,
}));
vi.mock("@/lib/tenant", () => ({ currentTenantId: async () => "tenant" }));
vi.mock("@/lib/woo/client", () => ({ wooRequest: fake.woo, wpV2Request: fake.wp }));
vi.mock("@/lib/smartstore/client", () => ({ smartRequest: fake.smart }));
vi.mock("@/lib/channels/seoPlugin", () => ({}));
vi.mock("@/lib/msc/seoMeta", () => ({}));
vi.mock("@/lib/msc/customFieldMeta", () => ({}));
vi.mock("@/lib/msc/publishCore", () => ({}));
vi.mock("@/lib/marketplace/registry", () => ({ isMarketplace: () => false }));
vi.mock("@/lib/msc/supplierRefreshFields", () => import("./supplierRefreshFields"));
vi.mock("@/lib/msc/publishOne", () => ({ errMsg: async (r: Response) => `HTTP ${r.status}` }));
vi.mock("@/lib/siteFeeds/notify", () => ({ noteProductsDeleted: async () => {}, noteProductsChanged: async () => {}, notePriceStock: async () => {} }));
import { unpublishFromChannel, bulkUnpublishFromChannel } from "../../app/(with-layout)/msc/[id]/publishActions";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const missing = () => json({ code: "woocommerce_rest_product_invalid_id" }, 404);
beforeEach(() => {
  vi.resetAllMocks();
  fake.channel.type = "woocommerce";
  fake.save.mockResolvedValue(undefined);
  fake.log.mockResolvedValue(undefined);
  fake.wp.mockResolvedValue(json({ deleted: true }));
});
describe("yayından kaldırma", () => {
  it.each([401, 403, 429, 500, 502])("HTTP %i olduğunda yayın ve medya bağlantılarını korur", async (status) => {
    fake.woo.mockResolvedValue(json({ code: "delete_failed" }, status));
    const result = await unpublishFromChannel("msc", "channel");
    expect(result.ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
    expect(fake.wp).not.toHaveBeenCalled();
  });
  it("2xx dönse bile ürün hâlâ sitedeyse bağlantıları korur", async () => {
    fake.woo.mockResolvedValue(json({ id: 123, status: "publish" }));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
    expect(fake.wp).not.toHaveBeenCalled();
  });
  it("silme sonrası doğrulama erişilemezse bağlantıları korur", async () => {
    fake.woo.mockResolvedValueOnce(json({ id: 123 })).mockResolvedValueOnce(json({}, 503));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
    expect(fake.wp).not.toHaveBeenCalled();
  });
  it("genel 404 yanıtını ürün silindi diye yorumlamaz", async () => {
    fake.woo.mockResolvedValue(json({ code: "rest_no_route" }, 404));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
  });
  it("ürünün yokluğunu doğruladıktan sonra taslağa geçirir", async () => {
    fake.woo.mockResolvedValueOnce(json({ id: 123 })).mockResolvedValueOnce(missing());
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(true);
    expect(fake.save).toHaveBeenCalledWith("tenant", "pub", expect.objectContaining({ status: "draft", wooProductId: null }));
    expect(fake.woo).toHaveBeenCalledTimes(2);
  });
  it("önceki denemede silinmiş ürünü güvenle tamamlar", async () => {
    fake.woo.mockResolvedValue(missing());
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(true);
    expect(fake.save).toHaveBeenCalled();
  });
  it("SmartStore HTTP hatasında yayın bağlantısını korur", async () => {
    fake.channel.type = "smartstore";
    fake.smart.mockResolvedValue(json({}, 403));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
  });
  it.each([true, undefined])("SmartStore Published=%s ise taslağa çekmez", async (published) => {
    fake.channel.type = "smartstore";
    fake.smart.mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ Id: 123, Published: published }));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
  });
  it("SmartStore yayından kaldırmayı doğrulayınca taslağa çeker", async () => {
    fake.channel.type = "smartstore";
    fake.smart.mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ Id: 123, Published: false }));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(true);
    expect(fake.save).toHaveBeenCalled();
  });
  it("Woo 400 invalid_id yanıtını da yokluk kanıtı olarak kabul eder", async () => {
    fake.woo.mockImplementation(async () => json({ code: "woocommerce_rest_product_invalid_id" }, 400));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(true);
    expect(fake.save).toHaveBeenCalled();
  });
  it("ağ hatasında yayın bağlantısını korur", async () => {
    fake.woo.mockRejectedValue(new Error("timeout"));
    expect((await unpublishFromChannel("msc", "channel")).ok).toBe(false);
    expect(fake.save).not.toHaveBeenCalled();
    expect(fake.wp).not.toHaveBeenCalled();
  });
  it("toplu kaldırmada hatalı silmeleri başarılı saymaz ve hata bilgisini döndürür", async () => {
    fake.woo.mockResolvedValue(json({}, 403));
    const result = await bulkUnpublishFromChannel(["msc1", "msc2"], "channel");
    expect(result.removed).toBe(0);
    expect(result.failed).toBe(2);
    expect(result.error).toBeTruthy();
  });
});
