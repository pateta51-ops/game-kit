import { describe, expect, it } from 'vitest';
import { leaks } from './play.ts';

// K905: verbatim copy of the pre-K905 `leaks` (one RegExp per secret per string), the comparison model.
function leaksReference(view: unknown, secrets: readonly string[], keys: readonly string[]): string[] {
  const out = new Set<string>();
  const hit = (t: string): void => {
    for (const x of secrets) if (x !== '' && (t === x || new RegExp(`(?<![A-Za-z0-9_])${x.replace(/\W/g, '\\$&')}(?![A-Za-z0-9_])`).test(t))) out.add(x);
  };
  const walk = (v: unknown): void => {
    if (typeof v === 'string') hit(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (keys.includes(k)) out.add(`key:${k}`); hit(k); walk(x); }
  };
  walk(view);
  return [...out];
}

const same = (view: unknown, secrets: string[], keys: string[] = []) => {
  const r = leaks(view, secrets, keys);
  expect(r).toEqual(leaksReference(view, secrets, keys));
  return r;
};

describe('sim-pool leaks (K905)', () => {
  it('a#12 does not leak #12; non-ASCII is not a word character', () => {
    expect(same('a#12', ['#12'])).toEqual([]);
    expect(same(' #12', ['#12'])).toEqual(['#12']);
    expect(same('éabc', ['abc'])).toEqual(['abc']);
    expect(same('a_b', ['b'])).toEqual([]);
  });
  it('whole string always counts; every occurrence counts', () => {
    expect(same('#12', ['#12'])).toEqual(['#12']);
    expect(same('xab ab', ['ab'])).toEqual(['ab']);
  });
  it('nested secrets', () => {
    expect(same('a-b', ['a-b', 'b'])).toEqual(['a-b', 'b']);
    expect(same('card-12', ['card-1'])).toEqual([]);
  });
  it('duplicates once, empty ignored, case-sensitive, numbers and booleans untested', () => {
    expect(same('ab', ['ab', 'ab', ''])).toEqual(['ab']);
    expect(same('AB', ['ab'])).toEqual([]);
    expect(same([1, true, null, 12], ['1', 'true', '12'])).toEqual([]);
  });
  it('keys are tested as strings and key:<k> comes first, in walk order', () => {
    expect(same({ b: 'z', rng: 'x' }, ['rng', 'z'], ['rng'])).toEqual(['z', 'key:rng', 'rng']);
    expect(same({ rng: { z: 1 } }, ['z', 'rng'], ['rng'])).toEqual(['key:rng', 'rng', 'z']);
    expect(same({ k: 1 }, [], ['k'])).toEqual(['key:k']);
  });
  it('within one string, the secrets own order', () => {
    expect(same('a b', ['b', 'a'])).toEqual(['b', 'a']);
  });
});

function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

describe('sim-pool leaks (K905) random comparison with the reference', () => {
  it('same findings in the same order for 6000 seeded cases', () => {
    const r = rng(905);
    const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)] as T;
    const alpha = ['a', 'b', 'c', '1', '_', '-', ' ', '.', '*', '(', '$', 'é'];
    const str = (n: number) => Array.from({ length: Math.floor(r() * n) + 1 }, () => pick(alpha)).join('');
    const strings: string[] = [];
    const value = (d: number): unknown => {
      const x = r();
      if (d > 2 || x < 0.45) { if (r() < 0.15) return pick([1, true, null]); const s = str(8); strings.push(s); return s; }
      if (x < 0.7) return Array.from({ length: Math.floor(r() * 4) }, () => value(d + 1));
      const o: Record<string, unknown> = {};
      for (let i = Math.floor(r() * 4); i > 0; i--) { const k = str(4); strings.push(k); o[k] = value(d + 1); }
      return o;
    };
    let hits = 0, nested = 0;
    for (let n = 0; n < 6000; n++) {
      strings.length = 0;
      const view = value(0);
      const secrets: string[] = [];
      for (let i = Math.floor(r() * 8); i >= 0; i--) {
        const u = r();
        const src = pick(strings.length && secrets.length && u < 0.3 ? secrets : strings.length && u < 0.85 ? strings : [str(4)]);
        const a = Math.floor(r() * src.length);
        secrets.push(src.slice(a, a + 1 + Math.floor(r() * 5)));
      }
      if (r() < 0.2 && secrets.length) secrets.push(pick(secrets));
      if (r() < 0.2) secrets.push('');
      const keys = r() < 0.3 ? [pick(strings.length ? strings : ['k'])] : [];
      const got = leaks(view, secrets, keys);
      expect(got).toEqual(leaksReference(view, secrets, keys));
      if (got.length) hits++;
      if (got.some((x) => got.some((y) => y !== x && x.includes(y)))) nested++;
    }
    expect(hits).toBeGreaterThan(600);
    expect(nested).toBeGreaterThan(30);
  });
});
