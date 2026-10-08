import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as evaluator from '../../../../../../../../packages/db/src/feeds-rules-eval';
import * as pipeline from '../../../../../../../../packages/db/src/feeds-pipeline';
import * as transforms from '../../../../../../../../packages/db/src/feeds-transforms';
const mocks = vi.hoisted(() => ({ cache: vi.fn(), mappings: vi.fn(), rules: vi.fn(), tenant: vi.fn(), fetch: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/tenant', () => ({ currentTenantId: mocks.tenant }));
vi.mock('../../xmlActions', () => ({ fetchFeedSampleForFeed: mocks.fetch }));
vi.mock('@velocity/db', () => ({
  getFeedSampleCache: mocks.cache, listMappings: mocks.mappings, getRulesWithConditions: mocks.rules,
  ruleMatches: evaluator.ruleMatches, evaluateRuleCondition: evaluator.evaluateRuleCondition,
  applyRuleAction: evaluator.applyRuleAction, mapProduct: pipeline.mapProduct, PRODUCT_FIELDS: transforms.PRODUCT_FIELDS,
}));
import { abTestRules, listRuleTestSamples } from './actions';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.tenant.mockResolvedValue('tenant');
  mocks.cache.mockResolvedValue({ cache: { products: [{ fields: [{ path: 'A', value: '6' }, { path: 'B', value: '5' }] }] }, cachedAt: new Date('2020-01-01') });
  mocks.mappings.mockResolvedValue([]);
  mocks.rules.mockResolvedValue([{ name: 'low stock', isActive: true, conditionLogic: 'and', actionType: 'skip', conditions: [{ sourcePath: 'A+B', operator: 'lt', compareValue: '10' }] }]);
});
describe('offline rule tests', () => {
  it('tests stale cached samples by index without an SKU or supplier request', async () => {
    const result = await abTestRules('feed', '', 0);
    expect(result).toMatchObject({ found: true, included: true, stale: true, cachedAt: '2020-01-01T00:00:00.000Z', results: [{ matched: false, conditions: [{ value: '11', components: [{ value: '6' }, { value: '5' }] }] }] });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('lists cached products without requiring a match mapping', async () => {
    const result = await listRuleTestSamples('feed');
    expect(result.samples).toEqual([{ index: 0, label: 'Örnek ürün 1' }]);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('returns a clear missing-cache error and never falls back to supplier', async () => {
    mocks.cache.mockResolvedValue({ cache: null, cachedAt: null });
    expect(await abTestRules('feed', 'sku')).toMatchObject({ found: false, error: expect.stringContaining('önbellek') });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('eşleşen kuralın SONUCUNU gösterir: Fiyat 1,94 + 1 → 2.94 (içe aktarmayla aynı eşleme ve sıra)', async () => {
    mocks.cache.mockResolvedValue({ cache: { products: [{ fields: [{ path: 'FIYAT', value: '1,94' }] }] }, cachedAt: new Date() });
    mocks.mappings.mockResolvedValue([{ targetField: 'price', sourcePath: 'FIYAT', required: false }]);
    mocks.rules.mockResolvedValue([{ name: 'Fiyatı 2 Doların Altındaki Ürünler', isActive: true, conditionLogic: 'and', actionType: 'add_subtract', actionConfig: { field: 'price', value: '1' },
      conditions: [{ sourcePath: 'FIYAT', operator: 'lte', compareValue: '2' }] }]);
    const result = await abTestRules('feed', '', 0);
    expect(result.included).toBe(true);
    expect(result.results?.[0]).toMatchObject({ matched: true, effect: { field: 'price', label: 'Fiyat', from: '1,94', to: '2.94' } });
  });
});
