import { expect, it } from 'vitest';
import { cardsCheckMain, deepShape, deepShapeOf, patternProblems, recordsHash, type CardRecord, type CardsCheckInput } from './index.ts';

const row = { id: 'P-01', ar: 'AR-1' };
const fixed = { ...row, fixed: ['resource'] };
const clauses = ['a', 'b', 'c'].map((card) => ({ id: card, card, text: '' }));
const record = (clause: string, fields: Record<string, unknown>): CardRecord => ({ id: clause, clause, op: 'gain', ...fields });
const game = (records: CardRecord[]): CardsCheckInput => ({
  faces: clauses, catalogue: { summary: { clauses: 3 }, patterns: [{ id: row.id, clauses }], oneOffs: [], interactions: [] },
  records, keys: [], rulings: [row.ar], arMap: [fixed],
  readings: records.map((r) => ({ clause: r.clause, verdict: 'ok', note: '', hash: recordsHash([r]) })),
});
const mismatch = [expect.stringMatching(/^P-01 has 2 shapes:/)];

it('pins the default output and compares only recipe-fixed values on opt-in', () => {
  const input = game(['A', 'B', 'A'].map((resource, n) => record(clauses[n]!.id, { resource, n })));
  const lines: string[] = [];
  expect(cardsCheckMain([], { ...input, arMap: [row] }, (line) => lines.push(line))).toBe(0);
  expect(lines.join('\n')).toBe('ok   clauses (0)\nok   restrictions (0)\nok   patterns (0)\nok   readings (0)');
  expect(patternProblems({ ...input, records: [input.records[0]!, input.records[2]!] })).toEqual([]);
  expect(patternProblems(input)).toEqual(mismatch);
  expect(cardsCheckMain([], input, (line) => lines.push(line))).toBe(1);
});

it('compares fixed step values in walk order, including repeated objects, with deepShapeOf', () => {
  const a = { op: 'gain', resource: 'A' }, b = { ...a, resource: 'B' };
  const first = record('a', { steps: [a, b, a] });
  const check = (steps: typeof a[]) => patternProblems({
    ...game([first, record('b', { steps })]), shape: deepShapeOf(['gate']),
  });
  expect(check([{ ...a }, b, { ...a }])).toEqual([]);
  expect(check([a, a, b])).toEqual(mismatch);
});

it('checks missing keys across all records of an encoded pattern, including excused clauses', () => {
  const arMap = [{ ...row, fixed: ['resource', 'typo'] }];
  const check = (records: CardRecord[]) => patternProblems({ ...game(records), arMap, allowShape: () => 'exception' });
  const other = record('outside', { typo: true });
  expect(check([other])).toEqual([]);
  expect(check([other, record('a', { steps: [{ resource: 'A' }] })])).toEqual(['P-01: fixed key typo is on no record']);
});

it('distinguishes a missing fixed key from a present value with a custom shape', () => {
  const input = game([record('a', { resource: false }), record('b', {})]);
  expect(patternProblems({ ...input, shape: () => 'gain' })).toEqual(mismatch);
});

it('compares objects and lists by content with deepShape', () => {
  const first = record('a', { resource: { a: 1, b: [{ x: 2, y: 3 }, 4] } });
  const check = (b: unknown[]) => patternProblems({ ...game([first, record('b', { resource: { b, a: 1 } })]), shape: deepShape });
  expect(check([{ y: 3, x: 2 }, 4])).toEqual([]);
  expect(check([4, { y: 3, x: 2 }])).toEqual(mismatch);
});

it('compares fixed values within split subgroups and across subgroups sharing wording', () => {
  const input = game(['A', 'B', 'B'].map((resource, n) => record(clauses[n]!.id, { resource })));
  expect(patternProblems({
    ...input, arMap: [{ ...fixed, split: true, groups: { a: 'first', b: 'first', c: 'second' } }],
    wording: (c) => c.id === 'b' ? 'other' : 'shared',
  })).toEqual([
    expect.stringMatching(/^P-01 wording "shared" has 2 shapes: a \{.*\}; c \{/),
    expect.stringMatching(/^P-01 subgroup "first" has 2 shapes: a \{.*\}; b \{/),
  ]);
});
