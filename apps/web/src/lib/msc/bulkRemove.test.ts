import { beforeEach, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ tenant: vi.fn(), rows: vi.fn(), remove: vi.fn(), release: vi.fn() }));
vi.mock("@velocity/db", () => ({ listSelectedWooPublications: fake.rows }));
vi.mock("@/lib/tenant", () => ({ currentTenantId: fake.tenant }));
vi.mock("../../app/(with-layout)/msc/[id]/publishActions", () => ({ unpublishFromChannel: fake.remove, releaseIfMissingOnChannel: fake.release }));
import { previewBulkRemoval, removeSelectedPublicationBatch } from "../../app/(with-layout)/msc/bulkRemoveActions";
const a = "00000000-0000-0000-0000-000000000001", b = "00000000-0000-0000-0000-000000000002";
const site = "00000000-0000-0000-0000-000000000003", other = "00000000-0000-0000-0000-000000000004";
beforeEach(() => { vi.resetAllMocks(); fake.tenant.mockResolvedValue("tenant"); fake.remove.mockResolvedValue({ ok: true }); });
it("özet seçili ürünleri site bazında gruplar; tekrar seçimi çoğaltmaz", async () => {
  fake.rows.mockResolvedValue([{ mscId: a, channelId: site, channelName: "A" }, { mscId: a, channelId: other, channelName: "B" }, { mscId: b, channelId: other, channelName: "B" }]);
  const result = await previewBulkRemoval([a, b, a]);
  expect(fake.rows).toHaveBeenCalledWith("tenant", [a, b]);
  expect(result).toMatchObject({ ok: true, selected: 2, sites: [{ id: site, ids: [a] }, { id: other, ids: [a, b] }] });
});
it("yalnız hedef sitedeki güncel yayını siler; diğer siteye dokunmaz", async () => {
  fake.rows.mockResolvedValue([{ mscId: a, channelId: site }, { mscId: b, channelId: other }]);
  const result = await removeSelectedPublicationBatch([a, b], site);
  expect(fake.remove).toHaveBeenCalledTimes(1);
  expect(fake.remove).toHaveBeenCalledWith(a, site);
  expect(result).toMatchObject({ ok: true, results: [{ id: a, state: "removed" }, { id: b, state: "skipped" }] });
});
it("silme hatasını başarılı saymaz ve tekrar denenebilir sonucu döndürür", async () => {
  fake.rows.mockResolvedValue([{ mscId: a, channelId: site }]);
  fake.remove.mockResolvedValue({ ok: false, error: "Ürün hâlâ sitede bulunuyor." });
  expect(await removeSelectedPublicationBatch([a], site)).toMatchObject({ results: [{ id: a, state: "failed" }] });
});
it("oturumsuz veya sınırı aşan istekte silme yapmaz", async () => {
  fake.tenant.mockResolvedValue(null);
  expect((await removeSelectedPublicationBatch([a], site)).ok).toBe(false);
  fake.tenant.mockResolvedValue("tenant");
  expect((await removeSelectedPublicationBatch(Array(6).fill(a), site)).ok).toBe(false);
  expect(fake.remove).not.toHaveBeenCalled();
});

it("'yalnız sitede olmayanlar' modu hiçbir ürünü silmez; yalnız sitede bulunmayanın bağını temizler", async () => {
  fake.rows.mockResolvedValue([{ mscId: a, channelId: site }, { mscId: b, channelId: site }]);
  fake.release.mockImplementation(async (id: string) => (id === a ? { ok: true, state: "released" } : { ok: true, state: "present" }));
  const result = await removeSelectedPublicationBatch([a, b], site, "missing");
  expect(fake.remove).not.toHaveBeenCalled();
  expect(result).toMatchObject({ ok: true, results: [{ id: a, state: "removed" }, { id: b, state: "present" }] });
});
it("site kontrol edilemezse bağ korunur ve başarısız sayılır", async () => {
  fake.rows.mockResolvedValue([{ mscId: a, channelId: site }]);
  fake.release.mockResolvedValue({ ok: false, state: "present", error: "Site kontrol edilemedi: 503" });
  expect(await removeSelectedPublicationBatch([a], site, "missing")).toMatchObject({ results: [{ id: a, state: "failed" }] });
});
