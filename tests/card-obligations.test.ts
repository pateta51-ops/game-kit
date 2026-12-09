import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { obligationInput } from './fixtures/card-obligations/index.ts';
import { inventory, runInventory, type InventoryInput } from '../components/card-harness/inventory.ts';
import type { ClauseObligation, ClauseRelationships } from '../components/card-harness/obligations.ts';

const gate = (input: InventoryInput) => {
  const lines: string[] = [];
  const status = runInventory(input, 'inventory.md', false, { read: () => null, write: () => {}, log: line => lines.push(line) });
  return { status, output: lines.join('\n') };
};
const requirement = (change: Partial<ClauseObligation>) => {
  const input = obligationInput();
  return { ...input, relationships: { ...input.relationships, obligations: [{ ...input.relationships.obligations[0]!, ...change }] } };
};
const evidence = (change: (report: ReturnType<ClauseRelationships['execute']>) => ReturnType<ClauseRelationships['execute']>) => {
  const input = obligationInput(), execute = input.relationships.execute;
  return { ...input, relationships: { ...input.relationships, execute: () => change(execute()) } };
};

describe('K903 clause relationships in the existing inventory', () => {
  it('binds the actual runtime resolve and refusal to the existing clause, pattern, receiver, ruling and batch', () => {
    const input = obligationInput();
    const execute = vi.fn(input.relationships.execute);
    const result = inventory({ ...input, relationships: { ...input.relationships, execute } });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(result.relationships?.problems).toEqual([]);
    expect(result.relationships?.verified).toEqual(['guarded-draw']);
    expect(result.relationships?.negativeExemptions).toEqual([]);
    expect(gate(input).status).toBe(0);
  });

  it.each([
    ['outside owning batch', () => requirement({ batch: 'C02' }), 'owning batch'],
    ['nonexistent clause', () => requirement({ clause: 'missing.1' }), 'unknown clause'],
    ['incompatible receiver', () => { const input = obligationInput(); return { ...input, relationships: { ...input.relationships, acceptsReceiver: () => false } }; }, 'incompatible receiver'],
    ['requirement without owning clause', () => requirement({ clause: '' }), 'clause'],
    ['duplicate ownership', () => { const input = obligationInput(); return { ...input, relationships: { ...input.relationships,
      batches: [...input.relationships.batches, { id: 'C03', clauses: ['pump.1'] }] } }; }, 'owned by multiple batches'],
    ['missing positive evidence', () => evidence(report => ({ ...report, cases: report.cases.filter(c => c.line !== 'pump.1' || c.name !== 'full resolve') })), 'positive'],
    ['missing negative evidence', () => evidence(report => ({ ...report, cases: report.cases.filter(c => c.name !== 'insufficient resource') })), 'negative'],
  ] as const)('rejects %s without relying on balanced inventory counts', (_name, input, expected) => {
    const result = gate(input());
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain(expected);
  });

  it('rejects a wrong pattern, a known but inapplicable ruling, and an unknown ruling', () => {
    for (const change of [{ pattern: 'spark.1' }, { ruling: 'AR-DRAW' }, { ruling: 'AR-MISSING' }]) {
      const result = gate(requirement(change));
      expect(result.status, result.output).toBe(1);
      expect(result.output).toMatch(/pattern|ruling/);
    }
  });

  it('checks real receiver ownership through existing line records and routes', () => {
    expect(gate(requirement({ receiver: 'draw' })).status).toBe(1);
    const input = obligationInput();
    const broken = { ...input, lines: [{ id: 'pump.1', records: ['missing-record'] }] };
    const result = gate(broken);
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('unknown record');
  });

  it('rejects duplicate obligation, batch, pattern and executable case identities', () => {
    const input = obligationInput(), relation = input.relationships;
    for (const relationships of [
      { ...relation, obligations: [...relation.obligations, ...relation.obligations] },
      { ...relation, batches: [...relation.batches, relation.batches[0]!] },
      { ...relation, catalogue: { ...relation.catalogue, patterns: [...relation.catalogue.patterns, relation.catalogue.patterns[0]!] } },
    ]) expect(gate({ ...input, relationships }).status).toBe(1);
    const duplicate = gate(evidence(report => ({ ...report, cases: [...report.cases, report.cases[0]!] })));
    expect(duplicate.status, duplicate.output).toBe(1);
    expect(duplicate.output).toContain('duplicate executable case');
  });

  it('rejects empty enabled requirements, missing owners and duplicate catalogue, record and line IDs before running', () => {
    const input = obligationInput(), relation = input.relationships;
    const execute = vi.fn(relation.execute);
    for (const changed of [
      { ...input, relationships: { ...relation, obligations: [] } },
      { ...input, relationships: { ...relation, batches: [{ id: 'C01', clauses: ['pump.1', 'spark.1', 'scoop.1'] }] } },
      { ...input, relationships: { ...relation, catalogue: { ...relation.catalogue, oneOffs: [...relation.catalogue.oneOffs, relation.catalogue.patterns[0]!.clauses[0]!] } } },
      { ...input, records: [...input.records!, input.records![0]!] },
      { ...input, lines: [...input.lines!, input.lines![0]!] },
    ]) expect(gate({ ...changed, relationships: { ...changed.relationships, execute } }).status).toBe(1);
    expect(execute).not.toHaveBeenCalled();
    expect(gate(requirement({ batch: 'C-MISSING' })).status).toBe(1);
  });

  it('requires an actual refusal kind even when a resolve case has the requested negative name', () => {
    const result = gate(evidence(report => ({ ...report, cases: report.cases.map(c => c.name === 'insufficient resource' ? { ...c, kind: 'resolve' } : c) })));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('negative');
  });

  it('does not count a passed refusal as the positive resolution (K903)', () => {
    const result = gate(evidence(report => ({ ...report, cases: report.cases.map(c => c.name === 'full resolve' ? { ...c, kind: 'not-offered' } : c) })));
    expect(result.status, result.output).toBe(1);
    expect(result.output).toContain('positive case full resolve needs a passing resolve');
  });

  it('accepts a not-fired observation as the negative evidence (K903)', () => {
    const result = gate(evidence(report => ({ ...report, cases: report.cases.map(c => c.name === 'insufficient resource' ? { ...c, kind: 'not-fired' } : c) })));
    expect(result.status, result.output).toBe(0);
  });

  it('requires both cases by default and reports a scoped negative exemption separately', () => {
    const input = obligationInput();
    const { negativeCase: _unused, ...row } = input.relationships.obligations[0]!;
    const required = { ...input, relationships: { ...input.relationships, obligations: [row] } };
    expect(gate(required).status).toBe(1);
    const excepted = { ...required, relationships: { ...required.relationships,
      obligations: [{ ...row, negativeInapplicable: 'This separately reviewed obligation has no refusal condition.' }] } };
    const result = inventory(excepted);
    expect(result.relationships?.problems).toEqual([]);
    expect(result.relationships?.verified).toEqual([]);
    expect(result.relationships?.negativeExemptions).toEqual([{ id: 'guarded-draw', reason: 'This separately reviewed obligation has no refusal condition.' }]);
    expect(result.report).toContain('negative not verified');
    expect(gate(excepted).status).toBe(0);
    expect(gate({ ...required, relationships: { ...required.relationships, obligations: [{ ...row, negativeInapplicable: ' ' }] } }).status).toBe(1);
  });

  it('propagates current runtime failures, missing kind metadata and thrown execution errors', () => {
    expect(gate(evidence(report => ({ ...report, problems: ['live outcome differs'] }))).status).toBe(1);
    expect(gate(evidence(report => ({ ...report, cases: report.cases.map(({ kind: _unused, ...rest }) => rest) }))).status).toBe(1);
    const input = obligationInput();
    expect(gate({ ...input, relationships: { ...input.relationships, execute: () => { throw new Error('engine failed'); } } }).status).toBe(1);
    expect(gate(evidence(report => ({ ...report, cases: report.cases.map(c => c.name === 'full resolve' ? { ...c, status: 'exempt' } : c) }))).status).toBe(1);
  });

  it('reports when receiver compatibility authority is unavailable and supports the existing one-off identity', () => {
    const input = obligationInput();
    const { acceptsReceiver: _unused, ...relationships } = input.relationships;
    const result = inventory({ ...input, relationships: { ...relationships,
      obligations: [{ id: 'simple-gain', clause: 'spark.1', pattern: 'spark.1', receiver: 'gainResource', ruling: 'AR-DRAW', batch: 'C01',
        positiveCase: 'full resolve', negativeInapplicable: 'The reviewed unconditional gain has no eligibility condition.' }] } });
    expect(result.relationships?.problems).toEqual([]);
    expect(result.relationships?.receiverCompatibilityAuthoritySupplied).toBe(false);
    expect(result.report).toContain('compatibility authority not supplied');
    expect(result.relationships?.negativeExemptions).toHaveLength(1);
  });

  it('invokes the current engine again on each inventory run instead of reusing its prior report', () => {
    const input = obligationInput();
    let changed = false;
    const execute = vi.fn(() => {
      const report = input.relationships.execute();
      return changed ? { ...report, cases: report.cases.filter(c => c.name !== 'insufficient resource') } : report;
    });
    const current = { ...input, relationships: { ...input.relationships, execute } };
    expect(gate(current).status).toBe(0);
    changed = true;
    expect(gate(current).status).toBe(1);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('preserves legacy inventory callers without the option', () => {
    const { relationships: _unused, ...legacy } = obligationInput();
    expect(inventory(legacy)).not.toHaveProperty('relationships');
    expect(gate(legacy).status).toBe(0);
  });

  it('asserts actual command exit codes for the real suite and missing refusal control', () => {
    const command = fileURLToPath(new URL('./fixtures/card-obligations/index.ts', import.meta.url));
    for (const [args, expected] of [[[], 0], [['--bad-negative'], 1]] as const) {
      const result = spawnSync(process.execPath, [command, ...args], { encoding: 'utf8' });
      expect(result.error).toBeUndefined();
      expect(result.status, result.stdout + result.stderr).toBe(expected);
    }
  });
});
