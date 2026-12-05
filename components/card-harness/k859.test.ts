import { describe, expect, it } from 'vitest';
import { inventory, inventoryFindings, runInventory, type InventoryInput, type InventoryIo, type RanRecord } from './index.ts';

const path = 'cards.test.ts';
const a = "it('CL-A resolves', () => { expect(run()).toBe(1) })";
const b = "it('CL-B resolves', () => { expect(run()).toBe(1) })";
const rec = (test: string, ran: string[], file = path): RanRecord => ({ file, test, ran, root: '.' });
const input = {
  pieces: [{ kind: 'op', id: 'gain' }],
  clauses: [{ id: 'CL-A', cards: [] }, { id: 'CL-B', cards: [] }],
  tests: [{ path, text: a + '\n' + b }],
  ran: [rec('CL-A resolves', ['clause:CL-A', 'clause:CL-B', 'op:gain'])],
};
const own = { ...input, depth: true, ownTest: true };
const findings = (given: InventoryInput): string[] => inventoryFindings(inventory(given));
function run(given: InventoryInput, known?: string) {
  const log: string[] = [];
  const io: InventoryIo = { read: () => known ?? null, write: () => undefined, log: (line) => log.push(line) };
  const code = runInventory(known === undefined ? given : { ...given, known: { file: 'known.txt' } }, 'report.md', false, io);
  return { code, log };
}

describe('K859 own clause dispatch', () => {
  it('leaves the default citation and findings unchanged', () => {
    const legacy = { ...input, depth: true };
    const inv = inventory(legacy);
    expect(inv.rows.map((r) => [r.key, r.direct])).toEqual([
      ['op:gain', [`${path} › CL-A resolves`]],
      ['clause:CL-A', [`${path} › CL-A resolves`]],
      ['clause:CL-B', [`${path} › CL-B resolves`]],
    ]);
    expect(findings(legacy)).toEqual([]);
    expect(run(legacy)).toEqual({ code: 0, log: ['inventory: 3 pieces and clauses, 0 uncited; ok'] });
    const disabled = { ...legacy, ownTest: false };
    expect(JSON.stringify(inventory(disabled))).toBe(JSON.stringify(inv));
    expect(run(disabled)).toEqual(run(legacy));
  });

  it('rejects dispatches from another clause test or the same title in another file', () => {
    const inv = inventory({ ...own, ran: [...input.ran, rec('CL-B resolves', ['clause:CL-B'], 'other.test.ts')] });
    expect(inv.rows.map((r) => [r.key, r.direct])).toEqual([
      ['op:gain', [`${path} › CL-A resolves`]],
      ['clause:CL-A', [`${path} › CL-A resolves`]],
      ['clause:CL-B', []],
    ]);
    expect(inventoryFindings(inv)).toEqual(['not-dispatched:CL-B']);
  });

  it('credits a matching dispatch by one of the clause’s counted tests', () => {
    const complete = {
      ...own,
      tests: [{ path, text: a + '\n' + b + "\ntest('CL-B alternate', () => { assert(run()) })" }],
      ran: [...input.ran, rec('CL-B alternate', ['clause:CL-B'])],
    };
    expect(inventory(complete).rows.find((r) => r.key === 'clause:CL-B')?.direct).toEqual([`${path} › CL-B alternate`]);
    expect(run(complete).code).toBe(0);
  });

  it.each([
    "it('CL-B resolves', () => { dispatch() })",
    String.raw`it('CL-B resolve\x73', () => { dispatch() })`,
    "const title = 'CL-B resolves'; it(title, () => { expect(dispatch()).toBe(1) })",
  ])('rejects ambiguous dispatch evidence from a second suite: %s', (duplicate) => {
    const given = {
      ...own,
      tests: [{ path, text: [a, `describe('first', () => { ${b} })`, `describe('second', () => { ${duplicate} })`].join('\n') }],
      ran: [...input.ran, rec('CL-B resolves', ['clause:CL-B'])],
    };
    expect(inventory(given).rows.find((r) => r.key === 'clause:CL-A')?.direct).toEqual([`${path} › CL-A resolves`]);
    expect(findings(given)).toContain('not-dispatched:CL-B');
    expect(run(given).log.join('\n')).toContain('ambiguous test title');
  });

  it('withholds dispatch credit when a computed title prevents checking uniqueness', () => {
    const given = { ...own, tests: [{ path, text: a + '\n' + b + '\nit(makeTitle(), () => { dispatch() })' }] };
    expect(findings(given)).toEqual(['not-dispatched:CL-A', 'not-dispatched:CL-B']);
    expect(run(given).log.join('\n')).toContain('a test title could not be read statically');
  });

  it('matches the JavaScript value of a test title with escapes', () => {
    const given = {
      ...own,
      tests: [{ path, text: a + '\n' + String.raw`it('CL-B isn\'t idle \u{1F600} \x21', () => { expect(run()).toBe(1) })` }],
      ran: [...input.ran, rec("CL-B isn't idle 😀 !", ['clause:CL-B'])],
    };
    expect(findings(given)).toEqual([]);
    expect(inventory(given).rows.find((r) => r.key === 'clause:CL-B')?.direct).toEqual([`${path} › CL-B isn't idle 😀 !`]);
    expect(run(given).code).toBe(0);
  });

  it('exits 1 when a missing dispatch is the only finding', () => {
    expect(findings(own)).toEqual(['not-dispatched:CL-B']);
    expect(run(own).code).toBe(1);
  });

  it('counts a clause with missing dispatch evidence in the CLI total', () => {
    expect(run(own).log.at(-1)).toContain('inventory: 3 pieces and clauses, 1 uncited');
  });

  it('preserves piece dispatch credit with depth off', () => {
    const given = {
      ...own,
      depth: false,
      tests: [{ path, text: [a, b, "it('operation resolves', () => { expect(run()).toBe(1) })"].join('\n') }],
      ran: [rec('CL-A resolves', ['clause:CL-A']), rec('CL-B resolves', ['clause:CL-B']), rec('operation resolves', ['op:gain'])],
    };
    const inv = inventory(given);
    expect(inventoryFindings(inv)).toEqual([]);
    expect(inv.depth).toBe(false);
  });

  it('reports missing counted tests separately from missing own dispatches', () => {
    const neither = { ...own, tests: [{ path, text: b }] };
    expect(findings(neither)).toEqual(['op:gain', 'clause:CL-A', 'not-dispatched:CL-B']);
    expect(run(neither)).toMatchObject({
      code: 1,
      log: expect.arrayContaining([
        'inventory: clause:CL-A has no full-resolve test (titled with its id, its body asserts)',
        'inventory: clause:CL-B has full-resolve tests but none dispatched it',
      ]) as string[],
    });
    expect(inventory(neither).uncited).toEqual(['op:gain', 'clause:CL-A']);
  });

  it('applies rule 24 before joining dispatches and requires evidence when the log is omitted', () => {
    const skipped = b.replace('it(', 'it.skip(');
    const noAssert = "it('CL-B idle', () => { run() })";
    const { ran, ...withoutLog } = own;
    const uncounted = {
      ...own,
      tests: [{ path, text: [a, skipped, noAssert].join('\n') }],
      ran: [...ran, rec('CL-B resolves', ['clause:CL-B']), rec('CL-B idle', ['clause:CL-B'])],
    };
    expect(findings(uncounted)).toEqual(['clause:CL-B']);
    expect(findings(withoutLog)).toEqual(['op:gain', 'not-dispatched:CL-A', 'not-dispatched:CL-B']);
  });

  it('accepts both finding kinds in known and flags a transition or a fix as stale', () => {
    const neither = {
      ...own,
      clauses: [...input.clauses, { id: 'CL-C', cards: [] }],
    };
    const known = 'clause:CL-C\nnot-dispatched:CL-B\n';
    const waived = run(neither, known);
    expect(waived.code).toBe(0);
    expect(waived.log).toEqual(['inventory: 4 pieces and clauses, 2 uncited; ok']);
    expect(run({ ...neither, baseline: ['clause:CL-C', 'clause:CL-B'] }).code).toBe(0);
    const stale = 'inventory: baseline lists "not-dispatched:CL-B", which is gone: remove it from known.txt';
    const changed = run({ ...neither, tests: [{ path, text: a }] }, known);
    expect(changed.code).toBe(1);
    expect(changed.log).toContain('inventory: clause:CL-B has no full-resolve test (titled with its id, its body asserts)');
    expect(changed.log).toContain(stale);
    const fixed = run({ ...neither, ran: [...input.ran, rec('CL-B resolves', ['clause:CL-B'])] }, known);
    expect(fixed.code).toBe(1);
    expect(fixed.log).toContain(stale);
  });
});
