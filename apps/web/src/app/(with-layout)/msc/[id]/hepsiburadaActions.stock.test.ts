import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ tenant: vi.fn(), credentials: vi.fn(), card: vi.fn(), upsert: vi.fn(), publication: vi.fn(), complete: vi.fn(), publish: vi.fn(), fast: vi.fn(), logs: vi.fn() }));
vi.mock('@/lib/tenant', () => ({ currentTenantId: mocks.tenant, currentUserId: async () => null }));
vi.mock('@velocity/db', () => ({ getChannelCredentials: mocks.credentials, getMasterStockCard: mocks.card, upsertPublication: mocks.upsert, getPublication: mocks.publication, completePublicationSync: mocks.complete, insertSyncLogs: mocks.logs }));
vi.mock('@/lib/marketplace/registry', () => ({ getMarketplaceAdapter: vi.fn() }));
vi.mock('@/lib/marketplace/hepsiburada/publish', () => ({ hbImportProduct: mocks.publish, hbFastListing: mocks.fast }));
vi.mock('@/lib/msc/publishCore', () => ({ marketplaceSalePrice: () => 100, marketplaceQuantity: (card: { stock: number }, extra = 0) => card.stock + extra }));
import { publishToHepsiburada, linkHepsiburadaProduct } from './hepsiburadaActions';
const settings = { categoryId: 1, categoryName: 'Kategori', brand: 'Marka', merchantSku: 'sku', barcode: 'barcode', warrantyMonths: 0, variantGroupId: '', attributes: [] };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.tenant.mockResolvedValue('tenant'); mocks.credentials.mockResolvedValue({ type: 'hepsiburada' });
  mocks.card.mockResolvedValue({ stock: 4, images: ['image'], name: 'ürün' });
  mocks.publication.mockResolvedValue({ id: 'pub', manualStock: 2, pendingAt: null });
  mocks.publish.mockResolvedValue({ ok: true, trackingId: 'batch' });
  mocks.logs.mockResolvedValue(undefined); mocks.complete.mockResolvedValue(undefined);
});
it('uses current stored extra stock when unchanged settings omit manualStock', async () => {
  expect(await publishToHepsiburada('msc', 'channel', settings)).toMatchObject({ ok: true });
  expect(mocks.publish).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ stock: 6 }));
  expect(mocks.complete).toHaveBeenCalled();
});
it('rejects a stale stock edit before issuing a supplier-side publish', async () => {
  mocks.upsert.mockRejectedValue(new Error('Stok değişti'));
  expect(await publishToHepsiburada('msc', 'channel', { ...settings, manualStock: 8, expectedManualStock: 7 })).toMatchObject({ ok: false, error: 'Stok değişti' });
  expect(mocks.publish).not.toHaveBeenCalled();
});

it('fast listing uses current publication extra stock and tracks concurrent changes', async () => {
  mocks.fast.mockResolvedValue({ ok: true, trackingId: 'batch' });
  expect(await linkHepsiburadaProduct('msc', 'channel', 'sku')).toMatchObject({ ok: true });
  expect(mocks.fast).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ stock: 6 }));
  expect(mocks.complete).toHaveBeenCalled();
});
