import { describe, expect, it } from 'vitest';
import { OPENING_TIMES, PACK_DEFAULTS, motesDraw, openingStart, openingStep, openingTimes, packComplete, packOdds, rollPack, seededRng, tearComplete, tearProgress, tearRelease, type OpeningAction, type PackDef } from './index.ts';

const pool = Array.from({ length: 200 }, (_, i) => `c${String(i)}`);
const def: PackDef = { id: 'p', pool, tiers: [{ weight: 75 }, { weight: 20 }, { weight: 5 }] };
const none = new Set<string>();

describe('draw', () => {
  it('lands weights within 1 point over 100,000 seeded draws', () => {
    const rng = seededRng(7);
    const c = [0, 0, 0];
    for (let i = 0; i < 100000; i += 1) c[rollPack(def, none, rng)[0]!.tier]! += 1;
    [0.75, 0.2, 0.05].forEach((p, t) => expect(Math.abs(c[t]! / 100000 - p)).toBeLessThan(0.01));
  });
  it('redistributes the weight of an emptied tier', () => {
    const owned = new Set(pool.map((i) => `2:${i}`));
    const rng = seededRng(3);
    const c = [0, 0, 0];
    for (let i = 0; i < 20000; i += 1) c[rollPack(def, owned, rng)[0]!.tier]! += 1;
    expect(c[2]).toBe(0);
    expect(Math.abs(c[0]! / 20000 - 75 / 95)).toBeLessThan(0.01);
  });
  it('is deterministic for a seed, draws in the pool, never an owned item', () => {
    const a = Array.from({ length: 50 }, ((r) => () => rollPack(def, none, r))(seededRng(9)));
    const b = Array.from({ length: 50 }, ((r) => () => rollPack(def, none, r))(seededRng(9)));
    expect(a).toEqual(b);
    const owned = new Set(pool.filter((_, i) => i % 2).flatMap((i) => [0, 1, 2].map((t) => `${String(t)}:${i}`)));
    const rng = seededRng(1);
    for (let i = 0; i < 2000; i += 1) {
      const [p] = rollPack(def, owned, rng);
      expect(pool).toContain(p!.item);
      expect(owned.has(`${String(p!.tier)}:${p!.item}`)).toBe(false);
    }
  });
  it('odds sum to 1, or 0 when complete; slots never repeat an item; empty when nothing remains', () => {
    expect(packOdds(def, none).reduce((a, o) => a + o.probability, 0)).toBeCloseTo(1);
    const all = new Set(pool.flatMap((i) => [0, 1, 2].map((t) => `${String(t)}:${i}`)));
    expect(packOdds(def, all).every((o) => o.probability === 0 && o.remaining === 0)).toBe(true);
    expect(packComplete(def, all)).toBe(true);
    expect(packComplete(def, none)).toBe(false);
    expect(rollPack(def, all, seededRng(1))).toEqual([]);
    const five = rollPack({ ...def, slots: 5 }, none, seededRng(2));
    expect(new Set(five.map((p) => p.item)).size).toBe(5);
  });
});

describe('opening reducer', () => {
  const run = (s: ReturnType<typeof openingStart>, ...a: OpeningAction[]) => a.reduce(openingStep, s);
  it('advances strictly in order and charging waits for assetsReady', () => {
    let s = openingStart(false);
    expect(run(s, { type: 'charged' }, { type: 'burstEnd' }, { type: 'done' }).phase).toBe('sealed');
    s = run(s, { type: 'tear' });
    expect(s.phase).toBe('charging');
    s = run(s, { type: 'charged' });
    expect(s.phase).toBe('charging');
    expect(run(s, { type: 'done' }).phase).toBe('charging');
    s = run(s, { type: 'ready', ready: true });
    expect(s.phase).toBe('burst');
    s = run(s, { type: 'burstEnd' });
    expect(s.phase).toBe('cards');
    expect(run(s, { type: 'done' }).phase).toBe('revealed');
  });
  it('the tear completes once; an empty reward goes straight to revealed', () => {
    const a = run(openingStart(), { type: 'tear' });
    expect(run(a, { type: 'tear' })).toBe(a);
    expect(run(openingStart(), { type: 'tear', empty: true }).phase).toBe('revealed');
  });
  it('every timer is 0 at instant and at 0, scaled otherwise', () => {
    for (const sp of ['instant', 0] as const) for (const tier of [0, 1, 2]) {
      const t = openingTimes(tier, sp);
      const { tier: ti, ...rest } = t;
      expect([...Object.values(rest), ti.charge, ti.flip, ti.flash, ti.splashAt].every((v) => v === 0)).toBe(true);
    }
    expect(openingTimes(2, 2).tier.charge).toBe(OPENING_TIMES.tiers[2]!.charge * 2);
    expect(openingTimes(9, 1).tier.turns).toBe(2.5);
  });
});

describe('tear', () => {
  it('maps horizontal travel only, clamped, either direction', () => {
    expect(tearProgress(0, 1000)).toBe(0);
    expect(tearProgress(-120, 100)).toBe(1);
    expect(tearProgress(-60, 100)).toBe(0.5);
    expect(tearProgress(120, 1000)).toBe(0.5);
    expect(tearProgress(9999, 1000)).toBe(1);
  });
  it('completes at 0.94 on move; 0.5 on release; a tap rips; a drag springs back', () => {
    expect(tearComplete(0.93)).toBe(false);
    expect(tearComplete(PACK_DEFAULTS.tear.complete)).toBe(true);
    expect(tearRelease(0.5, false)).toBe('complete');
    expect(tearRelease(0.2, true)).toBe('rip');
    expect(tearRelease(0.2, false)).toBe('reset');
  });
});

describe('motes', () => {
  const fake = () => {
    const pts: { x: number; y: number }[] = [];
    const ctx = { beginPath() {}, fill() {}, arc(x: number, y: number) { pts.push({ x, y }); }, globalAlpha: 1, fillStyle: '' } as unknown as CanvasRenderingContext2D;
    return { ctx, pts };
  };
  it('draws 22 in a narrow box, 42 in a wide one, and wraps inside the box', () => {
    for (const [w, n] of [[600, 22], [1200, 42]] as const) {
      const { ctx, pts } = fake();
      const draw = motesDraw({ colours: ['#fff', '#0ff'] });
      for (const t of [0, 5000, 90000]) { pts.length = 0; draw(ctx, t, w, 400); expect(pts.length).toBe(n); expect(pts.every((p) => p.x >= 0 && p.x < w && p.y >= -12 && p.y <= 412)).toBe(true); }
    }
  });
  it('is the same for a seed and draws nothing at instant', () => {
    const a = fake(); const b = fake(); const c = fake();
    motesDraw({ colours: ['a', 'b'], seed: 4 })(a.ctx, 300, 800, 500);
    motesDraw({ colours: ['a', 'b'], seed: 4 })(b.ctx, 300, 800, 500);
    motesDraw({ colours: ['a', 'b'], speed: 'instant' })(c.ctx, 300, 800, 500);
    expect(a.pts).toEqual(b.pts);
    expect(c.pts.length).toBe(0);
  });
});
