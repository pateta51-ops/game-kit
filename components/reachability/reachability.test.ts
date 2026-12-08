import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reachability } from './index.ts';

// fake book: key = node|held|visits(of n2)
const links: Record<string, string[]> = { n1: ['n2', 'n3'], n2: ['n1', 'n4'], n3: ['n5'], n4: ['n1'], n5: ['n6'], n6: [] };
const next = (key: string): string[] => {
  const [node = '', held = '', visits = '0'] = key.split('|');
  const v = Number(visits);
  const out: string[] = [];
  for (const to of links[node] ?? []) {
    if (to === 'n3' && held !== 'k') continue; // locked link
    if (to === 'n6' && v < 2) continue; // opens at 2 visits
    const nv = to === 'n2' ? Math.min(v + 1, 2) : v;
    let nh = held;
    if (to === 'n4' && held === 'k') nh = 'x'; // one-way loss of the item
    out.push(`${to}|${nh}|${nv}`);
  }
  if (node === 'n2' && held === '') out.push(`n2|k|${v}`); // pick up
  return out;
};
const goal = (k: string) => k.startsWith('n6|');

describe('reachability (K891)', () => {
  it('finds winnable keys, the count and doom steps on a fake book', () => {
    const r = reachability('n1||0', next, goal, 1000);
    expect(r.winnable).toContain('n1||0');
    expect(r.winnable).not.toContain('n1|x|2');
    expect(r.winnable).toContain('n4||2');
    expect(r.doom).toContainEqual({ from: 'n2|k|2', to: 'n4|x|2' });
    expect(r.doom.some((d) => d.to.startsWith('n4|'))).toBe(true);
    expect(r.doom.every((d) => r.winnable.includes(d.from) && !r.winnable.includes(d.to))).toBe(true);
    expect(r.reached).toBeGreaterThan(r.winnable.length);
  });
  it('a key behind a locked link is reached only with the item', () => {
    const r = reachability('n1||0', next, goal, 1000);
    expect(r.winnable.some((k) => k.startsWith('n3|k|'))).toBe(true);
    expect(r.winnable.some((k) => k.startsWith('n3||'))).toBe(false);
  });
  it('a visit count opens a link at 2', () => {
    const r = reachability('n5|k|1', next, goal, 100);
    expect(r.winnable).toEqual([]);
    expect(reachability('n5|k|2', next, goal, 100).winnable).toEqual(['n5|k|2', 'n6|k|2']);
  });
  it('a start with no way to the goal gives nothing winnable', () => {
    expect(reachability('n4|x|0', next, goal, 100)).toMatchObject({ winnable: [], doom: [] });
  });
  it('throws naming the limit only when over it', () => {
    const chain = (k: string) => (Number(k) < 9 ? [String(Number(k) + 1)] : []);
    expect(reachability('0', chain, () => false, 10).reached).toBe(10);
    expect(() => reachability('0', chain, () => false, 9)).toThrow(/limit 9/);
  });
  it('duplicates in next make no duplicate steps', () => {
    const r = reachability('s', (k) => (k === 's' ? ['g', 'g', 'x', 'x'] : []), (k) => k === 'g', 10);
    expect(r.doom).toEqual([{ from: 's', to: 'x' }]);
  });
  it('equals a naive fixed point on seeded random graphs', () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    let withDoom = 0, empty = 0;
    for (let g = 0; g < 200; g++) {
      const n = 2 + Math.floor(rnd() * 9);
      const adj: string[][] = Array.from({ length: n }, () => []);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (rnd() < 0.2) adj[i]!.push(`k${j}`);
      const goals = new Set<string>();
      for (let i = 0; i < n; i++) if (rnd() < 0.2) goals.add(`k${i}`);
      const nx = (k: string) => adj[Number(k.slice(1))] ?? [];
      const r = reachability('k0', nx, (k) => goals.has(k), 100);
      const reached = new Set(['k0']);
      for (let ch = true; ch;) { ch = false; for (const k of [...reached]) for (const t of nx(k)) if (!reached.has(t)) { reached.add(t); ch = true; } }
      const win = new Set([...reached].filter((k) => goals.has(k)));
      for (let ch = true; ch;) { ch = false; for (const k of reached) if (!win.has(k) && nx(k).some((t) => win.has(t))) { win.add(k); ch = true; } }
      const doom: { from: string; to: string }[] = [];
      for (const s of win) for (const t of new Set(nx(s))) if (!win.has(t)) doom.push({ from: s, to: t });
      doom.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : 1));
      expect(r.winnable).toEqual([...win].sort());
      expect(r.reached).toBe(reached.size);
      expect(r.doom).toEqual(doom);
      if (doom.length) withDoom++;
      if (!win.size) empty++;
    }
    expect(withDoom).toBeGreaterThan(10);
    expect(empty).toBeGreaterThan(10);
  });
  it('runs the README recipe', () => {
    const readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
    const example = /## Use it in 10 lines\s+```ts\r?\n([\s\S]*?)```/.exec(readme)?.[1];
    if (!example) throw new Error('reachability README example missing');
    const output = execFileSync(process.execPath, ['--input-type=module-typescript', '-'], {
      input: example.replace(/from ['"]\.\.\/kit\/reachability\/index['"]/, `from ${JSON.stringify(new URL('./index.ts', import.meta.url).href)}`),
      encoding: 'utf8',
    });
    expect(output.trim()).toBe('[{"from":"a|0","to":"p|0"}]');
  });
});
