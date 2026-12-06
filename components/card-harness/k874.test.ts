import { describe, expect, it } from 'vitest';
import { cardsRenderMain, type RenderMainInput } from './index.ts';

// K874: a fake game's `cards:render <batch> [--printed]`.
const input: RenderMainInput<{ id: string; kind: string; line: string; n?: number }> = {
  lines: [{ id: 'a#1', text: 'Gain 3 coins.' }, { id: 'a#2', text: 'Shuffle the moon.' }, { id: 'b#1', text: 'Draw 2 cards.' }],
  records: [{ id: 'r1', kind: 'gain', line: 'a#1', n: 3 }, { id: 'r2', kind: 'moon', line: 'a#2' }, { id: 'r3', kind: 'gain', line: 'b#1', n: 9 }],
  templates: { gain: (r) => `You gain ${String(r.n)} coins.` },
  batch: (id) => (id === 'a' ? ['a#1', 'a#2'] : []),
};
const run = (argv: string[]) => { const out: string[] = []; const code = cardsRenderMain(argv, input, (l) => out.push(l)); return { code, text: out.join('\n') }; };
describe('K874 cards:render', () => {
  it('prints each clause with its English and a render-gap for a record with no template', () => {
    const { code, text } = run(['a']);
    expect(code).toBe(0);
    expect(text).toContain('a#1 | Gain 3 coins.');
    expect(text).toContain('r1: You gain 3 coins.');
    expect(text).toContain('[render-gap moon:');
    expect(text).not.toContain('b#1');
  });
  it('--printed prints the clause texts and none of the English', () => {
    const { code, text } = run(['a', '--printed']);
    expect(code).toBe(0);
    expect(text).toBe('a#1 | Gain 3 coins.\na#2 | Shuffle the moon.\ncards:render a: 2 clauses, 2 records, 1 render-gaps, 0 stray');
    expect(text).not.toContain('You gain');
  });
  it('a batch whose ids match no line exits 1', () => {
    const out: string[] = [];
    expect(cardsRenderMain(['ghost'], { ...input, batch: () => ['nope#1'] }, (l) => out.push(l))).toBe(1);
    expect(cardsRenderMain(['ghost', '--printed'], { ...input, batch: () => ['nope#1'] }, (l) => out.push(l))).toBe(1);
  });
  it('prints one summary line with clause, record, render-gap and stray counts in both modes', () => {
    const stray = { ...input, records: [...input.records, { id: 'r4', kind: 'gain', line: 'zz', n: 1 }] };
    for (const argv of [['a'], ['a', '--printed']]) {
      const out: string[] = [];
      cardsRenderMain(argv, stray, (l) => out.push(l));
      expect(out.at(-1)).toBe('cards:render a: 2 clauses, 2 records, 1 render-gaps, 1 stray');
    }
  });
  it('with out set, writes <out>/<batch>.md and <batch>.printed.md', () => {
    const files: Record<string, string> = {};
    const o = { ...input, out: 'docs/cards/render', write: (p: string, t: string) => void (files[p] = t) };
    cardsRenderMain(['a'], o, () => {});
    cardsRenderMain(['a', '--printed'], o, () => {});
    expect(files['docs/cards/render/a.md']).toContain('r1: You gain 3 coins.');
    expect(files['docs/cards/render/a.printed.md']).toBe('a#1 | Gain 3 coins.\na#2 | Shuffle the moon.\n');
    expect(Object.keys(files)).toHaveLength(2);
  });
  it('an unknown batch exits non-zero', () => {
    expect(run(['zzz']).code).toBe(1);
    expect(run([]).code).toBe(2);
  });
});
