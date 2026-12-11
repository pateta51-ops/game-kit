import { describe, expect, it } from 'vitest';
import { contentGate } from './contentGate.ts';
import { operandMutants as indexOperandMutants } from './index.ts';
import { operandMutants, runClauseMutations, type ClauseMutation, type OperandSweepOptions } from './mutations.ts';
import type { SpecGame, SpecRow } from './spec.ts';

interface RecordData { line: string; draw: number; discard: number }
const records: readonly RecordData[] = [{ line: 'C-01', draw: 2, discard: 1 }, { line: 'C-02', draw: 3, discard: 0 }];
const game: SpecGame<RecordData, number, string, number, number> = {
  records,
  play(hand, act, rs) {
    const r = rs.find(x => x.line === act);
    if (r?.draw === 99) throw new Error('engine broke');
    return hand + (r?.draw ?? 0) - (r?.discard ?? 0);
  },
  check(actual, expected) { return actual === expected ? undefined : 'wrong hand size'; },
};
const rows: readonly SpecRow<number, string, number>[] = [{ line: 'C-01', layout: 4, act: 'C-01', expect: 5 }];
const options = { validate: (rs: readonly RecordData[]) => rs.some(r => r.draw < 0) ? ['negative draw'] : [] };
const mutant = (id: string, mutate: ClauseMutation<RecordData>['mutate'], recordIndex = 0): ClauseMutation<RecordData> => ({ id, line: 'C-01', recordIndex, mutate });
const removeFirst = mutant('remove-first', () => null);
const removeSecond = { ...mutant('remove-second', () => null, 1), line: 'C-02' };
const completeRows = [...rows, { line: 'C-02', layout: 4, act: 'C-02', expect: 7 }];

function mutationGate(problems: readonly string[]): boolean {
  return contentGate({
    packs: [{ path: 'clause mutations', validate: () => problems.map(message => ({ code: 'clause-mutation', severity: 'error', message })) }],
    readGenerated: () => undefined,
  }, () => undefined).failed;
}

describe('K561 clause mutation checks', () => {
  it('fails the content gate when a required clause is absent despite a killed mutant for another clause', () => {
    const report = runClauseMutations(game, rows, [removeFirst], options);
    expect(report.killed).toBe(1);
    expect(mutationGate(report.problems)).toBe(true);
    expect(report.missing).toEqual(['C-02']);
    expect(report.problems).toContain('C-02: no spec row with executable expectations');
  });
  it('fails the content gate for nonempty content with no spec rows or mutants', () => {
    const report = runClauseMutations(game, [], [], options);
    expect(mutationGate(report.problems)).toBe(true);
    expect(report.problems).toEqual([
      'C-01: no spec row with executable expectations',
      'C-02: no spec row with executable expectations',
    ]);
  });
  it('reports a clause with no executable expectation even when it has a mutant', () => {
    const report = runClauseMutations(game, [{ ...completeRows[1]!, expect: [] }, ...rows], [removeFirst, removeSecond], options);
    expect(report.results.map(r => r.status)).toEqual(['killed', 'uncovered']);
    expect(report.problems).toContain('C-02: no spec row with executable expectations');
  });
  it('rejects duplicate clause declarations', () => {
    const duplicated = { ...options, requiredLines: ['C-01', 'C-01', 'C-02'] };
    expect(() => runClauseMutations(game, completeRows, [removeFirst, removeSecond], duplicated)).toThrow('duplicate required clause: C-01');
    const malformed = { ...game, lineOf: (r: RecordData) => [r.line, r.line] };
    expect(() => runClauseMutations(malformed, completeRows, [removeFirst, removeSecond], options)).toThrow('duplicate clause C-01 in record 0');
  });
  it('rejects unknown exemptions and accepts a clause explicitly exempted with a reason', () => {
    const invalid = { ...options, exempt: { 'C-02': ' ', 'C-03': 'unknown', 'C-01': 'contradicts executable evidence' } };
    const report = runClauseMutations(game, rows, [removeFirst], invalid);
    expect(report.problems).toEqual(expect.arrayContaining([
      'C-01: exemption conflicts with a spec row or mutant',
      'C-02: exemption needs a reason',
      'C-03: exemption names an unknown clause',
    ]));
    const exempt = { 'C-02': 'Reference entry consumed by the UI only' };
    const displayRecordGame = { ...game, records: [records[0]!, { line: 'C-02', draw: 0, discard: 0 }] };
    const valid = runClauseMutations(displayRecordGame, rows, [removeFirst], { ...options, exempt });
    expect(mutationGate(valid.problems)).toBe(false);
    expect(valid.missing).toEqual([]);
    expect(valid.exempted).toEqual([{ line: 'C-02', reason: exempt['C-02'] }]);
  });
  it('retains independent catalogue clauses and ignores inherited exemption keys', () => {
    const report = runClauseMutations(game, completeRows, [removeFirst, removeSecond], {
      ...options, requiredLines: ['C-01', 'C-02', 'toString'],
    });
    expect(report.missing).toEqual(['toString']);
    expect(mutationGate(report.problems)).toBe(true);
  });
  it('permits multiple records referring to one clause and validates each target', () => {
    const repeatedOwner = { ...game, records: [...records, { line: 'C-01', draw: 1, discard: 1 }] };
    const report = runClauseMutations(repeatedOwner, completeRows, [removeFirst, removeSecond], options);
    expect(report.results.map(r => r.status)).toEqual(['killed', 'killed']);
    expect(report.problems).toEqual([]);
  });

  it('kills a wrong amount, missing effect and incorrect optional discard', () => {
    const report = runClauseMutations(game, completeRows, [
      mutant('amount', r => ({ ...r, draw: 3 })),
      mutant('remove', () => null),
      mutant('discard', r => ({ ...r, discard: 0 })),
      removeSecond,
    ], options);
    expect(report.killed).toBe(4);
    expect(report.total).toBe(4);
    expect(report.problems).toEqual([]);
    expect(report.missing).toEqual([]);
    expect(mutationGate(report.problems)).toBe(false);
    expect(records[0]).toEqual({ line: 'C-01', draw: 2, discard: 1 });
  });
  it('reports a surviving mutation when assertions cannot distinguish outcomes', () => {
    const report = runClauseMutations(game, completeRows, [mutant('net', r => ({ ...r, draw: 3, discard: 2 })), removeSecond], options);
    expect(report.results[0]?.status).toBe('survived');
    expect(report.problems).toHaveLength(1);
  });
  it('does not count invalid content, unchanged records, unrelated records or a crash as killed', () => {
    const report = runClauseMutations(game, completeRows, [
      mutant('negative', r => ({ ...r, draw: -1 })),
      mutant('same', r => r),
      mutant('other', r => ({ ...r, draw: 2 }), 1),
      mutant('crash', r => ({ ...r, draw: 99 })),
      mutant('throw', () => { throw new Error('bad mutator'); }),
      removeSecond,
    ], options);
    expect(report.results.map(r => r.status)).toEqual(['invalid', 'invalid', 'invalid', 'error', 'error', 'killed']);
    expect(report.killed).toBe(1);
    expect(report.problems).toHaveLength(5);
  });
  it('requires a passing baseline and detects lines without mutants or rows', () => {
    const wrong = [{ ...rows[0]!, expect: 7 }, { line: 'C-02', layout: 4, act: 'C-02', expect: 7 }];
    const threeClauses = { ...game, records: [...records, { line: 'C-03', draw: 1, discard: 0 }] };
    const report = runClauseMutations(threeClauses, wrong, [
      mutant('wrong', r => ({ ...r, draw: 1 })),
      { ...mutant('missing-row', () => null, 2), line: 'C-03' },
    ], options);
    expect(report.results.map(r => r.status)).toEqual(['baseline-failed', 'uncovered']);
    expect(report.problems).toContain('C-02: no mutation supplied');
    expect(report.missing).toEqual(['C-02', 'C-03']);
  });
  it('isolates in-place edits to the mutation record and the playing adapter', () => {
    const edits: SpecGame<RecordData, number, string, number, number> = {
      ...game,
      play(hand, act, rs) {
        const result = game.play(hand, act, rs, false);
        if (rs[0]) rs[0].draw = 200;
        return result;
      },
    };
    const report = runClauseMutations(edits, rows, [
      mutant('in-place', r => { r.draw = 1; return r; }),
      mutant('same-again', r => r),
    ], options);
    expect(report.results.map(r => r.status)).toEqual(['killed', 'invalid']);
    expect(records[0]?.draw).toBe(2);
  });
  it('rejects duplicate mutation ids and invalid original content', () => {
    const one = mutant('same-id', () => null);
    expect(() => runClauseMutations(game, rows, [one, one], options)).toThrow('duplicate');
    expect(() => runClauseMutations(game, rows, [], { validate: () => ['bad original'] })).toThrow('invalid original content');
  });
});

describe('K908 operandMutants sweep', () => {
  it('re-exports operandMutants from the component index', () => {
    expect(typeof indexOperandMutants).toBe('function');
    expect(indexOperandMutants).toBe(operandMutants);
  });

  it('mutates numeric leaves with delta and optional decrement for positive values only', () => {
    const rec = { line: 'N-1', draw: 2, zero: 0, neg: -2 };
    const incOnly = operandMutants([rec]);
    expect(incOnly.map(m => ({ id: m.id, line: m.line, recordIndex: m.recordIndex, out: m.mutate(rec) }))).toEqual([
      { id: 'sweep N-1 draw 1', line: 'N-1', recordIndex: 0, out: { line: 'N-1', draw: 3, zero: 0, neg: -2 } },
      { id: 'sweep N-1 zero 1', line: 'N-1', recordIndex: 0, out: { line: 'N-1', draw: 2, zero: 1, neg: -2 } },
      { id: 'sweep N-1 neg 1', line: 'N-1', recordIndex: 0, out: { line: 'N-1', draw: 2, zero: 0, neg: -1 } },
    ]);

    const withDec = operandMutants([rec], { tryDecrement: true });
    expect(withDec.map(m => ({ id: m.id, draw: m.mutate(rec)?.draw, zero: m.mutate(rec)?.zero, neg: m.mutate(rec)?.neg }))).toEqual([
      { id: 'sweep N-1 draw 1', draw: 3, zero: 0, neg: -2 },
      { id: 'sweep N-1 draw 2', draw: 1, zero: 0, neg: -2 },
      { id: 'sweep N-1 zero 1', draw: 2, zero: 1, neg: -2 },
      { id: 'sweep N-1 neg 1', draw: 2, zero: 0, neg: -1 },
    ]);

    const custom = operandMutants([{ line: 'N-1', draw: 3 }], { numberDelta: 2, tryDecrement: true });
    expect(custom.map(m => m.mutate({ line: 'N-1', draw: 3 })?.draw)).toEqual([5, 2]);

    const dedupDec = operandMutants([{ line: 'N-1', draw: 3 }], { numberDelta: -1, tryDecrement: true });
    expect(dedupDec.map(m => m.mutate({ line: 'N-1', draw: 3 })?.draw)).toEqual([2]);

    expect(operandMutants([{ line: 'N-1', draw: 3 }], { numberDelta: 0 })).toEqual([]);
  });

  it('flips boolean leaves unless flipBooleans is false', () => {
    const rec = { line: 'B-1', optional: true, forced: false };
    const flipped = operandMutants([rec]);
    expect(flipped.map(m => ({ id: m.id, out: m.mutate(rec) }))).toEqual([
      { id: 'sweep B-1 optional 1', out: { line: 'B-1', optional: false, forced: false } },
      { id: 'sweep B-1 forced 1', out: { line: 'B-1', optional: true, forced: true } },
    ]);
    expect(operandMutants([rec], { flipBooleans: false })).toEqual([]);
  });

  it('drops pipe-delimited string entries and increments the first string integer run', () => {
    const rec = { line: 'S-1', tags: 'red|green|blue', single: 'only', formula: 'gain 2 then 4', dup: 'a|a' };
    const mutants = operandMutants([rec]);
    expect(mutants.map(m => ({ id: m.id, out: m.mutate(rec) }))).toEqual([
      { id: 'sweep S-1 tags 1', out: { ...rec, tags: 'green|blue' } },
      { id: 'sweep S-1 tags 2', out: { ...rec, tags: 'red|blue' } },
      { id: 'sweep S-1 tags 3', out: { ...rec, tags: 'red|green' } },
      { id: 'sweep S-1 formula 1', out: { ...rec, formula: 'gain 3 then 4' } },
      { id: 'sweep S-1 dup 1', out: { ...rec, dup: 'a' } },
    ]);

    const customDelta = operandMutants([{ line: 'S-1', formula: 'pay 5' }], { numberDelta: 3 });
    expect(customDelta.map(m => m.mutate({ line: 'S-1', formula: 'pay 5' })?.formula)).toEqual(['pay 8']);

    expect(operandMutants([rec], { dropPipeEntries: false, incrementStringNumbers: false })).toEqual([]);
  });

  it('replaces matching whole-word swaps without matching substrings', () => {
    const rec = { line: 'W-1', color: 'red', pair: 'red|gold', partial: 'darkred golden', token: 'gain +1 and +10' };
    const opts: OperandSweepOptions<typeof rec> = {
      swaps: { red: 'blue', gold: 'wood', '+1': '+2' },
      dropPipeEntries: false,
      incrementStringNumbers: false,
    };
    const mutants = operandMutants([rec], opts);
    expect(mutants.map(m => ({ id: m.id, out: m.mutate(rec) }))).toEqual([
      { id: 'sweep W-1 color 1', out: { ...rec, color: 'blue' } },
      { id: 'sweep W-1 pair 1', out: { ...rec, pair: 'blue|gold' } },
      { id: 'sweep W-1 pair 2', out: { ...rec, pair: 'red|wood' } },
      { id: 'sweep W-1 token 1', out: { ...rec, token: 'gain +2 and +10' } },
    ]);
  });

  it('drops items from multi-element arrays and recurses into single-element arrays', () => {
    const rec = {
      line: 'A-1',
      steps: [{ op: 'gain', amount: 2 }, { op: 'draw', amount: 1 }],
      solo: [{ op: 'pay', cost: 3 }],
    };
    const mutants = operandMutants([rec]);
    expect(mutants.map(m => ({ id: m.id, out: m.mutate(rec) }))).toEqual([
      { id: 'sweep A-1 steps.0 1', out: { ...rec, steps: [{ op: 'draw', amount: 1 }] } },
      { id: 'sweep A-1 steps.0.amount 1', out: { ...rec, steps: [{ op: 'gain', amount: 3 }, { op: 'draw', amount: 1 }] } },
      { id: 'sweep A-1 steps.1 1', out: { ...rec, steps: [{ op: 'gain', amount: 2 }] } },
      { id: 'sweep A-1 steps.1.amount 1', out: { ...rec, steps: [{ op: 'gain', amount: 2 }, { op: 'draw', amount: 2 }] } },
      { id: 'sweep A-1 solo.0.cost 1', out: { ...rec, solo: [{ op: 'pay', cost: 4 }] } },
    ]);

    const noDrops = operandMutants([rec], { dropArrayItems: false });
    expect(noDrops.map(m => m.id)).toEqual([
      'sweep A-1 steps.0.amount 1',
      'sweep A-1 steps.1.amount 1',
      'sweep A-1 solo.0.cost 1',
    ]);
  });

  it('skips configured keys recursively, filters lines keeping original indices, and handles shared line ids', () => {
    const recs = [
      { id: 'L-1', val: 1 },
      { id: 'L-2', clause: 'C', line: 'L-2', why: 'AR-1', op: 'gain', name: 'x1', activation: 'now', nested: { op: '1', name: '2', why: '3', val: 5 } },
      { id: 'L-3', val: 10 },
    ];
    const filtered = operandMutants(recs, { lines: ['L-2', 'L-3'] });
    expect(filtered.map(m => ({ id: m.id, line: m.line, recordIndex: m.recordIndex, out: m.mutate(recs[m.recordIndex]!) }))).toEqual([
      {
        id: 'sweep L-2 nested.val 1',
        line: 'L-2',
        recordIndex: 1,
        out: { ...recs[1]!, nested: { op: '1', name: '2', why: '3', val: 6 } },
      },
      { id: 'sweep L-3 val 1', line: 'L-3', recordIndex: 2, out: { id: 'L-3', val: 11 } },
    ]);

    const customSkip = operandMutants([{ tag: 'T-1', op: 'step1', secret: 4, count: 2 }], {
      lineOf: r => r.tag,
      skipKeys: ['tag', 'secret'],
    });
    expect(customSkip.map(m => m.id)).toEqual(['sweep T-1 op 1', 'sweep T-1 count 1']);

    const shared = [{ line: 'C-01', draw: 2 }, { line: 'C-01', draw: 1 }];
    const sharedMutants = operandMutants(shared);
    expect(sharedMutants.map(m => ({ id: m.id, recordIndex: m.recordIndex }))).toEqual([
      { id: 'sweep C-01 draw 1', recordIndex: 0 },
      { id: 'sweep C-01 draw 2', recordIndex: 1 },
    ]);
  });

  it('isolates mutations via structuredClone inside mutate(record)', () => {
    const rec = { line: 'I-1', nested: { counts: [1, 2], flag: false } };
    const mutants = operandMutants([rec]);
    const dropFirst = mutants.find(m => m.id === 'sweep I-1 nested.counts.0 1')!;
    const a = dropFirst.mutate(rec)!;
    const b = dropFirst.mutate(rec)!;
    expect(a.nested.counts).toEqual([2]);
    expect(b.nested.counts).toEqual([2]);
    expect(a).not.toBe(b);
    a.nested.counts.push(99);
    expect(b.nested.counts).toEqual([2]);
    expect(rec.nested.counts).toEqual([1, 2]);
  });

  it('integrates with runClauseMutations to kill all operand mutants and catch a surviving operand', () => {
    interface FakeCard {
      line: string;
      op: string;
      amount: number;
      optional: boolean;
      tags: string;
      formula: string;
      color: string;
      bonuses: number[];
    }
    interface FakeResult {
      amount: number;
      optional: boolean;
      tags: string;
      formula: string;
      color: string;
      bonuses: number[];
    }
    const fakeRecords: readonly FakeCard[] = [{
      line: 'F-1',
      op: 'reward',
      amount: 2,
      optional: false,
      tags: 'draw|score',
      formula: 'step 1',
      color: 'red',
      bonuses: [1, 2],
    }];
    const fakeGame: SpecGame<FakeCard, null, string, FakeResult, FakeResult> = {
      records: fakeRecords,
      play(_layout, act, rs) {
        const r = rs.find(x => x.line === act);
        if (!r) throw new Error('missing record');
        return {
          amount: r.amount,
          optional: r.optional,
          tags: r.tags,
          formula: r.formula,
          color: r.color,
          bonuses: [...r.bonuses],
        };
      },
      check(actual, expected) {
        if (actual.amount !== expected.amount) return 'amount differs';
        if (actual.optional !== expected.optional) return 'optional differs';
        if (actual.tags !== expected.tags) return 'tags differ';
        if (actual.formula !== expected.formula) return 'formula differs';
        if (actual.color !== expected.color) return 'color differs';
        if (actual.bonuses.join(',') !== expected.bonuses.join(',')) return 'bonuses differ';
        return undefined;
      },
    };
    const expected: FakeResult = {
      amount: 2,
      optional: false,
      tags: 'draw|score',
      formula: 'step 1',
      color: 'red',
      bonuses: [1, 2],
    };
    const fakeRows: readonly SpecRow<null, string, FakeResult>[] = [
      { line: 'F-1', layout: null, act: 'F-1', expect: expected },
    ];
    const sweep = operandMutants(fakeRecords, { swaps: { red: 'blue' } });
    expect(sweep.length).toBe(10);

    const killedReport = runClauseMutations(fakeGame, fakeRows, sweep, { validate: () => [] });
    expect(killedReport.killed).toBe(sweep.length);
    expect(killedReport.total).toBe(sweep.length);
    expect(killedReport.problems).toEqual([]);
    expect(mutationGate(killedReport.problems)).toBe(false);

    // Weak check that ignores `color`: the `red -> blue` operand mutant must survive.
    const weakGame: SpecGame<FakeCard, null, string, FakeResult, FakeResult> = {
      ...fakeGame,
      check(actual, exp) {
        if (actual.amount !== exp.amount) return 'amount differs';
        if (actual.optional !== exp.optional) return 'optional differs';
        if (actual.tags !== exp.tags) return 'tags differ';
        if (actual.formula !== exp.formula) return 'formula differs';
        if (actual.bonuses.join(',') !== exp.bonuses.join(',')) return 'bonuses differ';
        return undefined;
      },
    };
    const weakReport = runClauseMutations(weakGame, fakeRows, sweep, { validate: () => [] });
    const survivor = weakReport.results.find(r => r.id === 'sweep F-1 color 1');
    expect(survivor?.status).toBe('survived');
    expect(weakReport.killed).toBe(sweep.length - 1);
    expect(weakReport.problems).toContain('F-1/sweep F-1 color 1: survived: all relevant assertions still passed');
    expect(mutationGate(weakReport.problems)).toBe(true);
  });

  it('matches the K908 README recipe and guards against cyclic objects, non-finite numbers, and empty lines filter', () => {
    type Rec = { line: string; amount: number; color: string };
    const rs: readonly Rec[] = [{ line: 'C-1', amount: 2, color: 'red' }];
    const g: SpecGame<Rec, null, string, string, string> = {
      records: rs,
      play: (_l, act, list) => { const r = list.find(x => x.line === act); return `${String(r?.amount)}:${String(r?.color)}`; },
      check: (got, want) => (got === want ? undefined : `got ${got}`),
    };
    const specRows: readonly SpecRow<null, string, string>[] = [{ line: 'C-1', layout: null, act: 'C-1', expect: '2:red' }];
    const mutants = indexOperandMutants(rs, { swaps: { red: 'blue' } });
    const rep = runClauseMutations(g, specRows, mutants, { validate: () => [] });
    expect([rep.killed, rep.total]).toEqual([2, 2]);

    expect(operandMutants(rs, { lines: [] })).toEqual([]);
    expect(operandMutants([{ line: 'X-1', bad: Number.NaN, inf: Number.POSITIVE_INFINITY }])).toEqual([]);

    const cyclic: Record<string, unknown> = { line: 'CYC-1', n: 1 };
    cyclic['self'] = cyclic;
    expect(operandMutants([cyclic]).map(m => m.id)).toEqual(['sweep CYC-1 n 1']);
  });
});
