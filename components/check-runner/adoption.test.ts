import { relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adoptionCoverage, verifyAdoption, type AdoptionCase, type AdoptionObligation } from './adoption.ts';

const obligation = (): AdoptionObligation => ({ id: 'price', component: 'synthetic', script: 'test:price', behavior: 'A purchase uses the modified price.', consumerKind: 'test',
  adoption: { export: 'price', entry: 'index.ts', owner: 'src/purchase.ts', operation: 'purchase', callPath: ['purchase', 'price'], scenario: 'SC-price', negativeControl: 'manual-price', batch: 'B1', status: 'required' } });
const fixture = (): AdoptionCase<[number], number, { paid: number }> => ({ actual: n => n + 2, substitute: n => n + 3,
  prepare: price => () => ({ paid: price(3) }), bypass: () => () => ({ paid: 5 }), expected: { paid: 5 },
  validate: o => Number.isFinite(o.paid) ? [] : ['paid must be finite'] });

describe('K901 bounded operation adoption', () => {
  it('accepts a real call and wrapper while detecting a same-result bypass and semantic substitution', async () => {
    const c = fixture();
    const result = await verifyAdoption(obligation(), { ...c, prepare: price => {
      const wrapper = (n: number) => price(n);
      return () => ({ paid: wrapper(3) });
    } });
    expect(result).toMatchObject({ status: 'verified', baseline: { calls: 1, valid: true, matches: true }, substitution: { calls: 1, valid: true, matches: false }, bypass: { calls: 0, valid: true, matches: true }, problems: [] });
  });
  it('rejects an import-only/manual implementation with the correct visible result', async () => {
    const c = fixture();
    const r = await verifyAdoption(obligation(), { ...c, prepare: c.bypass });
    expect(r.status).toBe('failed');
    expect(r.problems).toContain('baseline bypassed the required operation during the action');
  });
  it('does not count initialization or discarded decoy calls as behavioral integration', async () => {
    for (const prepare of [
      (price: (n: number) => number) => { price(3); return () => ({ paid: 5 }); },
      (price: (n: number) => number) => () => { price(3); return { paid: 5 }; },
    ]) {
      const r = await verifyAdoption(obligation(), { ...fixture(), prepare });
      expect(r.status).toBe('failed');
      expect(r.problems).toContain('semantic substitution survived the observations');
    }
  });
  it('does not let a substituted setup result plus a discarded action call masquerade as action dependence', async () => {
    const r = await verifyAdoption(obligation(), { ...fixture(), prepare: price => {
      const paid = price(3);
      return () => { price(0); return { paid }; };
    } });
    expect(r.status).toBe('failed');
    expect(r.problems).toContain('semantic substitution survived the observations');
  });
  it('rejects a baseline defect and a control that changes nothing', async () => {
    expect((await verifyAdoption(obligation(), { ...fixture(), expected: { paid: 6 } })).status).toBe('failed');
    const c = fixture();
    expect((await verifyAdoption(obligation(), { ...c, substitute: c.actual })).problems).toContain('semantic substitution survived the observations');
  });
  it('fails when the baseline itself is wrong while the substitution still differs (line 93 guard)', async () => {
    const r = await verifyAdoption(obligation(), { ...fixture(), prepare: price => () => ({ paid: price(3) + 1 }) });
    expect(r.status).toBe('failed');
    expect(r.problems).toContain('baseline did not produce the independently expected valid observations');
  });
  it('fails when the substitution never calls the operation (line 97 guard)', async () => {
    const r = await verifyAdoption(obligation(), { ...fixture(), prepare: (() => { let n = 0; return (price: (x: number) => number) => () => (n++ === 0 ? { paid: price(3) } : { paid: 7 }); })() });
    expect(r.problems).toContain('substitution did not exercise the required operation during the action');
  });
  it('does not credit crashing or schema-invalid substitutions', async () => {
    for (const substitute of [() => { throw new Error('synthetic crash'); }, () => NaN]) {
      const r = await verifyAdoption(obligation(), { ...fixture(), substitute });
      expect(r.status).toBe('failed');
      expect(r.problems).toContain('substitution was invalid or crashed; this is not detection evidence');
    }
  });
  it('requires the bypass to reproduce the visible result without the operation', async () => {
    const c = fixture();
    expect((await verifyAdoption(obligation(), { ...c, bypass: () => () => ({ paid: 4 }) })).problems).toContain('bypass did not reproduce the same valid visible result');
    expect((await verifyAdoption(obligation(), { ...c, bypass: c.prepare })).problems).toContain('bypass still called the required operation; the negative control was not isolated');
  });
  it('copies expected observations before setup and isolates validation from them', async () => {
    const c = fixture();
    const r = await verifyAdoption(obligation(), { ...c, prepare: price => { c.expected.paid = 999; return () => ({ paid: price(3) }); },
      validate: o => { o.paid = 999; return []; } });
    expect(r.status).toBe('verified');
  });
  it('awaits the complete production action and builds fresh state three times', async () => {
    let setups = 0;
    const c = fixture();
    const prepare = (price: (n: number) => number) => { setups++; let paid = 0; return async () => { await Promise.resolve(); paid += price(3); return { paid }; }; };
    const bypass = () => { setups++; return async () => ({ paid: await Promise.resolve(5) }); };
    expect((await verifyAdoption(obligation(), { ...c, prepare, bypass })).status).toBe('verified');
    expect(setups).toBe(3);
  });
  it('requires one exact public-operation scope, rather than silently honoring a broad waiver', async () => {
    for (const adoption of [
      { ...obligation().adoption, status: 'exempt' }, { ...obligation().adoption, export: '*' },
      { ...obligation().adoption, entry: 'private.test.ts' }, { ...obligation().adoption, entry: relative('child', 'index.ts') },
      { ...obligation().adoption, owner: '' }, { ...obligation().adoption, callPath: [] },
    ]) await expect(verifyAdoption({ ...obligation(), adoption } as AdoptionObligation, fixture())).rejects.toThrow();
  });
  it('rejects observation-validation errors', async () => {
    for (const validate of [() => { throw new Error('bad checker'); }, () => ['']]) {
      expect((await verifyAdoption(obligation(), { ...fixture(), validate })).status).toBe('failed');
    }
  });
});

describe('K901 existing acceptance obligation coverage', () => {
  it('uses the receipt-bound component observations without a second table', async () => {
    const row = obligation(), report = await verifyAdoption(row, fixture());
    expect(adoptionCoverage({ componentObservations: [row] }, [report])).toEqual([]);
    expect(adoptionCoverage({ componentObservations: [row] }, [])).toEqual(['price: missing behavioral adoption report']);
    expect(adoptionCoverage({ componentObservations: [row] }, [report, report])).toContain('price: duplicate adoption report');
    expect(adoptionCoverage({}, [report])).toContain('price: report names no critical obligation');
    expect(adoptionCoverage({ componentObservations: [{ ...row, adoption: { ...row.adoption, batch: 'B2' } }] }, [report])).toContain('price: report scope differs from the bound obligation');
  });
  it('keeps non-opted acceptance rows compatible and rejects duplicate critical declarations', () => {
    expect(adoptionCoverage({ componentObservations: [{ id: 'ordinary-reference' }] }, [])).toEqual([]);
    expect(() => adoptionCoverage({ componentObservations: [obligation(), obligation()] }, [])).toThrow('duplicate critical');
  });
  it('does not count a failing report as completed coverage', async () => {
    const row = obligation(), c = fixture(), report = await verifyAdoption(row, { ...c, prepare: c.bypass });
    expect(adoptionCoverage({ componentObservations: [row] }, [report])).toContain('price: behavioral adoption did not pass');
  });
});
