import { expect, it } from 'vitest';
import { cardsCheckMain, deepShape, deepShapeOf, patternProblems, recordsHash, type CardRecord, type CardsCheckInput } from './index.ts';

const record = (steps: unknown): CardRecord => ({ id: 'a record', clause: 'a#1', steps });
const gain = { op: 'gain', n: 1 };
const launch = { op: 'launch', n: 1 };
const draw = { op: 'draw', n: 1 };
const records = [record([gain]), { ...record([launch]), id: 'b record', clause: 'b#1' }];
const clauses = [{ id: 'a#1', card: 'a', text: 'Gain 1.' }, { id: 'b#1', card: 'b', text: 'Launch 1.' }];
const game: CardsCheckInput = {
  faces: clauses.map(({ card, text }) => ({ card, text })),
  catalogue: { summary: { clauses: 2 }, patterns: [{ id: 'P-01', clauses }], oneOffs: [], interactions: [] },
  records, keys: [], words: {}, rulings: ['AR-1'], arMap: [{ id: 'P-01', ar: 'AR-1' }],
  readings: records.map((r) => ({ clause: r.clause, verdict: 'ok', note: '', hash: recordsHash([r]) })),
};

it('reports two shapes with deepShape and none by default', () => {
  expect(patternProblems(game)).toEqual([]);
  expect(patternProblems({ ...game, shape: deepShape })).toEqual([expect.stringMatching(/^P-01 has 2 shapes:/)]);
});

it('keeps step order and nested list boundaries', () => {
  expect(deepShape(record([gain, draw]))).not.toBe(deepShape(record([draw, gain])));
  expect(deepShape(record([[gain], draw]))).not.toBe(deepShape(record([gain, draw])));
});

it('counts repeated step objects and lists at each position', () => {
  expect(deepShape(record([gain, gain]))).toBe(deepShape(record([{ ...gain }, { ...gain }])));
  expect(deepShape(record([gain, gain]))).not.toBe(deepShape(record([gain])));
  const list = [gain];
  expect(deepShape(record([list, list]))).toBe(deepShape(record([[gain], [gain]])));
});

it('walks steps under non-restriction keys, including condition by default', () => {
  expect(deepShape({ ...record([]), condition: gain })).not.toBe(deepShape({ ...record([]), condition: draw }));
});

it('deepShapeOf skips restriction contents and keeps the restriction keys', () => {
  const shape = deepShapeOf(['gate']);
  expect(shape({ ...record([]), gate: gain })).toBe(shape({ ...record([]), gate: draw }));
  expect(shape({ ...record([]), gate: gain })).not.toBe(shape(record([])));
  expect(shape({ ...record([]), condition: gain })).not.toBe(shape({ ...record([]), condition: draw }));
});

it('includes nested restriction keys and branch names, and ignores restriction values', () => {
  const step = (then: unknown, otherwise: unknown = []) => record([{ op: 'if', then, else: otherwise }]);
  const optional = { ...gain, optional: true };
  expect(deepShape(step([optional]))).not.toBe(deepShape(step([gain])));
  expect(deepShape(step([optional]))).not.toBe(deepShape(step([], [optional])));
  expect(deepShape(step([optional]))).toBe(deepShape(step([{ optional: false, n: 3, op: 'gain', why: 'AR-1' }])));
});

it('visits a self-referencing record once and still reads its steps', () => {
  const steps: unknown[] = [];
  const cyclic = record(steps);
  steps.push(cyclic, gain);
  expect(deepShape(cyclic)).toContain('gain');
  expect(deepShape(cyclic)).not.toContain('a record');
});

it('preserves the entire default cards check output', () => {
  const log: string[] = [];
  expect(cardsCheckMain([], game, (line) => log.push(line))).toBe(0);
  expect(log).toEqual(['ok   clauses (0)', 'ok   restrictions (0)', 'ok   patterns (0)', 'ok   readings (0)']);
});

it('passes deepShape through cardsCheckMain and returns a failing exit code', () => {
  const log: string[] = [];
  expect(cardsCheckMain([], { ...game, shape: deepShape }, (line) => log.push(line))).toBe(1);
  expect(log).toContain('FAIL patterns (1)');
});

it("resolves shape 'deep' using the game's restriction keys", () => {
  const restricted = records.map((r) => ({ ...r, why: 'AR-1' }));
  const input = { ...game, records: restricted, readings: restricted.map((r) => ({ clause: r.clause, verdict: 'ok' as const, note: '', hash: recordsHash([r]) })) };
  const log = (line: string) => lines.push(line);
  const lines: string[] = [];
  expect(cardsCheckMain([], { ...input, shape: 'deep', keys: ['steps'] }, log)).toBe(0);
  expect(cardsCheckMain([], { ...input, shape: 'deep' }, log)).toBe(1);
  expect(lines).toContain('FAIL patterns (1)');
});
