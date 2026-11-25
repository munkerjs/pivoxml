import { describe, expect, it } from 'vitest';
import { evaluateOperator, ruleMatches } from './feeds-rules-eval';
const condition = (sourcePath: string) => [{ sourcePath, operator: 'lt' as const, compareValue: '10' }];
const values = (fields: Record<string, string>) => (path: string) => fields[path] ?? '';
describe('feed rule numeric conditions', () => {
  it.each([9, 10, 11])('compares the warehouse total %i against 10', (total) => {
    expect(ruleMatches(condition('Stok + StokBalgat + StokMacun'), 'and', values({ Stok: '3', StokBalgat: '2', StokMacun: String(total - 5) }))).toBe(total < 10);
  });
  it.each(['', 'unknown', 'abc9', '--2', '3-2', 'NaN'])('does not treat invalid numeric input %j as zero', (v) => {
    expect(evaluateOperator(v, 'lt', '10')).toBe(false);
    expect(evaluateOperator('0', 'gte', v)).toBe(false);
  });
  it.each(['Stok + Missing', 'Stok +', '+ Stok', 'Stok ++ Stok', '(Stok + Stok)', 'Stok * Stok'])('rejects missing or malformed expressions %s', (path) => {
    expect(ruleMatches(condition(path), 'and', values({ Stok: '1' }))).toBe(false);
  });
  it('rejects nonnumeric sum components', () => {
    expect(ruleMatches(condition('Stok + Other'), 'and', values({ Stok: '2', Other: 'yok' }))).toBe(false);
  });
  it('preserves exact keys and slash / namespace paths', () => {
    expect(ruleMatches(condition('a+b'), 'and', values({ 'a+b': '2' }))).toBe(true);
    expect(ruleMatches(condition('ns:Product/Stock + ns:Product/Other'), 'and', values({ 'ns:Product/Stock': '2', 'ns:Product/Other': '3' }))).toBe(true);
  });
  it('uses mapping number conventions for quantities and decimal totals', () => {
    expect(ruleMatches(condition('A+B'), 'and', values({ A: '1.000', B: '2' }))).toBe(false);
    expect(ruleMatches([{ sourcePath: 'A+B', operator: 'lt', compareValue: '2' }], 'and', values({ A: '1,2', B: '0,034' }))).toBe(false); // quantity parsing: 034 = 34
    expect(ruleMatches([{ sourcePath: 'A+B', operator: 'lt', compareValue: '2' }], 'and', values({ A: '1,20', B: '0,03' }))).toBe(true);
  });
  it('preserves legitimate empty text operators', () => {
    expect(ruleMatches([{ sourcePath: 'Missing', operator: 'empty', compareValue: '' }], 'and', values({}))).toBe(true);
  });
});

import { applyRules } from './feeds-pipeline';
import type { RuleWithConditions } from './feeds-rules';
describe('feed pipeline stock exclusion', () => {
  const rule = { isActive: true, actionType: 'skip', actionConfig: {}, conditionLogic: 'and', conditions: condition('A+B+C') } as RuleWithConditions;
  it.each([9, 10, 11])('skips only totals below ten: %i', (total) => {
    const result = applyRules([{ path: 'A', value: '3' }, { path: 'B', value: '4' }, { path: 'C', value: String(total - 7) }], { stock: String(total) }, [rule]);
    expect(result.skipped).toBe(total < 10);
    expect(result.product.stock).toBe(String(total));
  });
  it('does not mass-skip products when an input path is absent', () => {
    expect(applyRules([{ path: 'A', value: '3' }], { stock: '20' }, [rule]).skipped).toBe(false);
  });
});

import { evaluateRuleCondition } from './feeds-rules-eval';
it('bounds expression evaluation before resolving components', () => {
  let reads = 0;
  const result = evaluateRuleCondition(condition(Array(100).fill('A').join('+'))[0], () => { reads++; return ''; });
  expect(result.matched).toBe(false);
  expect(result.error).toContain('32');
  expect(reads).toBe(1);
});
it('provides component diagnostics and retains calculated decimal precision', () => {
  expect(evaluateRuleCondition(condition('A+B')[0], values({ A: '1.0020', B: '0.2320' }))).toMatchObject({ value: '1.234', matched: true });
  expect(evaluateRuleCondition(condition('A+B')[0], values({ A: '2' }))).toMatchObject({ matched: false, error: expect.stringContaining('B'), components: [{ numericValue: 2 }, { numericValue: null }] });
});

describe('stok ifadeleri (+500 / 500+ / >500)', () => {
  it('sayı olarak karşılaştırılır', () => {
    expect(evaluateOperator('+500', 'gt', '0')).toBe(true);
    expect(evaluateOperator('500+', 'gte', '500')).toBe(true);
    expect(evaluateOperator('> 500', 'lt', '100')).toBe(false);
    expect(evaluateOperator('+0', 'gt', '0')).toBe(false);
  });
});
