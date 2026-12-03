import { expect, it } from 'vitest';
import { cardsCheckMain, deepShape, patternProblems, recordsHash, type CardRecord, type CardsCheckInput } from './index.ts';

const clauses = ['a', 'b', 'c', 'd'].map((card) => ({ id: `${card}#1`, card, text: '' }));
const record = (clause: string, fields: Record<string, unknown>): CardRecord => ({ id: clause, clause, ...fields });
const records = [record('a#1', { op: 'x' }), record('b#1', { op: 'x', n: 1 }), record('c#1', { steps: [] }), record('d#1', { steps: [] })];
const row = { id: 'P-01', ar: 'AR-1', split: true };
const groups = { 'a#1': 'first', 'b#1': 'first', 'c#1': 'second', 'd#1': 'second' };
const game: CardsCheckInput = {
  faces: clauses, catalogue: { summary: { clauses: 4 }, patterns: [{ id: row.id, clauses }], oneOffs: [], interactions: [] },
  records, keys: [], rulings: [row.ar], arMap: [row],
  readings: records.map((r) => ({ clause: r.clause, verdict: 'ok', note: '', hash: recordsHash([r]) })),
};
const grouped = { ...game, arMap: [{ ...row, groups }] };
const mismatch = 'P-01 subgroup "first" has 2 shapes: a#1 {op}; b#1 {n,op}';

it('keeps the split output byte-identical until groups opt in, then reports only the mixed subgroup', () => {
  const log: string[] = [];
  expect(cardsCheckMain([], game, (line) => log.push(line))).toBe(0);
  expect(log).toEqual(['ok   clauses (0)', 'ok   restrictions (0)', 'ok   patterns (0)', 'ok   readings (0)']);
  log.length = 0;
  expect(cardsCheckMain([], grouped, (line) => log.push(line))).toBe(1);
  expect(log).toEqual(['ok   clauses (0)', 'ok   restrictions (0)', 'FAIL patterns (1)', `  ${mismatch}`, 'ok   readings (0)']);
});

it('requires membership for each encoded clause, even with a shape excuse', () => {
  expect(patternProblems({ ...game, records: records.slice(0, 2), allowShape: () => 'exception',
    arMap: [{ ...row, groups: { 'a#1': 'first' } }] })).toEqual(['P-01: clause b#1 is in no subgroup of the AR map']);
});

it('reports a stray groups entry even before the pattern is encoded', () => {
  expect(patternProblems({ ...game, records: [], arMap: [{ ...row, groups: { ...groups, stray: 'first' } }] }))
    .toEqual(['P-01: clause stray in AR-map groups is not in the pattern']);
});

it('reports groups without split alongside the usual whole-pattern comparison', () => {
  expect(patternProblems({ ...game, arMap: [{ id: row.id, ar: row.ar, groups }] })).toEqual([
    'P-01: groups needs split', 'P-01 has 3 shapes: a#1 {op}; b#1 {n,op}; c#1 {steps}',
  ]);
});

it('compares nested verbs within a subgroup with deepShape', () => {
  const a = record('a#1', { steps: [{ op: 'x' }] }), b = record('b#1', { steps: [{ op: 'y' }] });
  const input = { ...grouped, records: [a, b, ...records.slice(2)] };
  expect(patternProblems(input)).toEqual([]);
  expect(patternProblems({ ...input, shape: deepShape })).toEqual([
    `P-01 subgroup "first" has 2 shapes: a#1 {${deepShape(a)}}; b#1 {${deepShape(b)}}`,
  ]);
});

it('compares wording across subgroups and omits excused shapes from both comparisons', () => {
  const input = { ...grouped, wording: () => 'shared' };
  expect(patternProblems({ ...input, allowShape: (id) => id === 'b#1' ? 'exception' : null }))
    .toEqual(['P-01 wording "shared" has 2 shapes: a#1 {op}; c#1 {steps}']);
  expect(patternProblems(input)).toEqual(['P-01 wording "shared" has 3 shapes: a#1 {op}; b#1 {n,op}; c#1 {steps}', mismatch]);
});
