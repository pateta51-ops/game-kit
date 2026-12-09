import { describe, expect, it } from 'vitest';
import { anchorAt, clipArea, coveredBy, toStageRect } from './anchor.ts';

const area = { x: 0, y: 0, w: 1000, h: 800 };
const size = { w: 200, h: 100 };
const hit = (a: { x: number; y: number }, t: { x: number; y: number; w: number; h: number }) => a.x < t.x + t.w && a.x + size.w > t.x && a.y < t.y + t.h && a.y + size.h > t.y;

describe('toStageRect', () => {
  const stage = { x: 100, y: 50, w: 500, h: 400 };
  it('subtracts the corner and divides by the scale', () => {
    expect(toStageRect({ x: 200, y: 150, w: 50, h: 40 }, stage, { x: 0.5, y: 0.5 })).toEqual({ x: 200, y: 200, w: 100, h: 80 });
    expect(toStageRect({ x: 200, y: 150, w: 50, h: 40 }, stage, { x: 2, y: 2 })).toEqual({ x: 50, y: 50, w: 25, h: 20 });
    expect(toStageRect({ x: 200, y: 150, w: 50, h: 40 }, stage, { x: 1, y: 2 })).toEqual({ x: 100, y: 50, w: 50, h: 20 });
  });
});

describe('anchorAt', () => {
  const edges = { top: { x: 450, y: 0, w: 100, h: 140 }, bottom: { x: 450, y: 660, w: 100, h: 140 }, left: { x: 0, y: 330, w: 100, h: 140 }, right: { x: 900, y: 330, w: 100, h: 140 }, middle: { x: 450, y: 330, w: 100, h: 140 } };
  for (const [name, t] of Object.entries(edges))
    it(`beside a target at the ${name}: inside the area, never on it`, () => {
      const a = anchorAt(t, size, area, 8);
      expect(hit(a, t)).toBe(false);
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + size.w).toBeLessThanOrEqual(1000);
      expect(a.y + size.h).toBeLessThanOrEqual(800);
    });
  it('never covers the target when no side fits; goes outside the area on the side that leaves it least (K807)', () => {
    const t = { x: 50, y: 50, w: 100, h: 100 };
    const s = { w: 150, h: 150 };
    const a = anchorAt(t, s, { x: 0, y: 0, w: 200, h: 200 }, 8);
    expect(a.x < t.x + t.w && a.x + s.w > t.x && a.y < t.y + t.h && a.y + s.h > t.y).toBe(false);
  });
  it('in a stage scaled 0.5 and 2 the converted result is still clear of the target', () => {
    for (const k of [0.5, 2]) {
      const stage = { x: 10, y: 20, w: 1000 * k, h: 800 * k };
      const t = toStageRect({ x: 10 + 100 * k, y: 20 + 300 * k, w: 100 * k, h: 140 * k }, stage, { x: k, y: k });
      expect(t).toEqual({ x: 100, y: 300, w: 100, h: 140 });
      expect(hit(anchorAt(t, size, area, 8), t)).toBe(false);
    }
  });
  it('several targets: inside the area and clear of each when only the middle is free; a union rect goes outside (K809)', () => {
    const big = { x: 0, y: 0, w: 3272, h: 2040 };
    const sz = { w: 820, h: 1577 };
    const a = { x: 0, y: 600, w: 1000, h: 800 };
    const b = { x: 2272, y: 600, w: 1000, h: 800 };
    const clear = (p: { x: number; y: number }, t: typeof a) => !(p.x < t.x + t.w && p.x + sz.w > t.x && p.y < t.y + t.h && p.y + sz.h > t.y);
    const p = anchorAt([a, b], sz, big, 8);
    expect(clear(p, a) && clear(p, b)).toBe(true);
    expect(p.x >= 0 && p.y >= 0 && p.x + sz.w <= big.w && p.y + sz.h <= big.h).toBe(true);
    const u = anchorAt({ x: 0, y: 600, w: 3272, h: 800 }, sz, big, 8);
    expect(u.x >= 0 && u.y >= 0 && u.x + sz.w <= big.w && u.y + sz.h <= big.h).toBe(false);
  });
  it('a single rect keeps the v0.303.0 result (K809)', () => {
    expect(anchorAt({ x: 50, y: 50, w: 100, h: 100 }, { w: 150, h: 150 }, { x: 0, y: 0, w: 200, h: 200 }, 8)).toEqual({ x: 25, y: -108 });
  });
  it('a one-element list equals a single rect (K809)', () => {
    const t = edges.middle;
    expect(anchorAt([t], size, area, 8)).toEqual(anchorAt(t, size, area, 8));
  });
});

describe('anchorAt options (K811)', () => {
  const t = { x: 400, y: 300, w: 100, h: 140 };
  it('sides: [right] puts the box right of the target where today picks above', () => {
    expect(anchorAt(t, size, area, 8).y).toBeLessThan(300);
    expect(anchorAt(t, size, area, 8, { sides: ['right'] })).toEqual({ x: 508, y: 320 });
  });
  it('sides falls through to the next side that fits, then to the default rule', () => {
    const edge = { x: 900, y: 330, w: 100, h: 140 };
    const a = anchorAt(edge, size, area, 8, { sides: ['right', 'left'] });
    expect(a.x).toBe(692);
    expect(hit(anchorAt(edge, size, area, 8, { sides: ['right'] }), edge)).toBe(false);
  });
  it('keepClear moves the box off an element it would cover today', () => {
    const other = { x: 380, y: 160, w: 140, h: 120 };
    expect(hit(anchorAt(t, size, area, 8), other)).toBe(true);
    const a = anchorAt(t, size, area, 8, { keepClear: [other] });
    expect(hit(a, other)).toBe(false);
    expect(hit(a, t)).toBe(false);
  });
  it('a sides list that does not fit, or a far keepClear, equals the usual rule (K811)', () => {
    const edge = { x: 900, y: 330, w: 100, h: 140 };
    expect(anchorAt(edge, size, area, 8, { sides: ['right'] })).toEqual(anchorAt(edge, size, area, 8));
    expect(anchorAt(t, size, area, 8, { keepClear: [{ x: 410, y: 310, w: 10, h: 10 }] })).toEqual(anchorAt(t, size, area, 8));
    expect(anchorAt(t, size, area, 8, { keepClear: [{ x: 0, y: 740, w: 50, h: 50 }, { x: 940, y: 0, w: 50, h: 50 }] })).toEqual(anchorAt(t, size, area, 8));
  });
  it('a target ringed by keepClear rects still gets a box inside the area, off the target (K811)', () => {
    const ring = [{ x: 0, y: 0, w: 1000, h: 290 }, { x: 0, y: 450, w: 1000, h: 350 }, { x: 0, y: 290, w: 390, h: 160 }, { x: 510, y: 290, w: 490, h: 160 }];
    const a = anchorAt(t, size, area, 8, { keepClear: ring });
    expect(hit(a, t)).toBe(false);
    expect(a.x >= 0 && a.y >= 0 && a.x + size.w <= 1000 && a.y + size.h <= 800).toBe(true);
  });
});

describe('coveredBy (K818)', () => {
  const t = { x: 450, y: 330, w: 100, h: 140 };
  const ring = [{ x: 450, y: 150, w: 100, h: 170 }, { x: 450, y: 480, w: 100, h: 170 }, { x: 250, y: 330, w: 190, h: 140 }, { x: 560, y: 330, w: 190, h: 140 }];
  it('a ringed target: every side blocked, the placed box reports what it covers', () => {
    const kc = [{ x: 0, y: 0, w: 10, h: 10 }, ...ring];
    const at = anchorAt(t, { w: 200, h: 100 }, { x: 0, y: 0, w: 1000, h: 800 }, 8, { keepClear: kc });
    const c = coveredBy(at, { w: 200, h: 100 }, kc);
    expect(c.length).toBeGreaterThan(0);
    expect(c).not.toContain(0);
  });
  it('a free side reports []', () => {
    const kc = [ring[0]!];
    const at = anchorAt(t, { w: 200, h: 100 }, { x: 0, y: 0, w: 1000, h: 800 }, 8, { keepClear: kc });
    expect(coveredBy(at, { w: 200, h: 100 }, kc)).toEqual([]);
  });
  it('touching edges is not covered', () => {
    expect(coveredBy({ x: 0, y: 0 }, { w: 100, h: 100 }, [{ x: 100, y: 0, w: 50, h: 50 }, { x: 0, y: 100, w: 50, h: 50 }])).toEqual([]);
    expect(coveredBy({ x: 0, y: 0 }, { w: 100, h: 100 }, [{ x: 99, y: 0, w: 50, h: 50 }])).toEqual([0]);
  });
});

describe('clipArea (K888)', () => {
  const vp = { w: 1000, h: 600 };
  it('cuts a tall area to the window minus the inset', () => {
    expect(clipArea({ x: 0, y: -200, w: 1000, h: 1200 }, 8, vp)).toStrictEqual({ x: 8, y: 8, w: 984, h: 584 });
  });
  it('leaves an area inside the window as it is', () => {
    expect(clipArea({ x: 50, y: 40, w: 300, h: 200 }, 1, vp)).toStrictEqual({ x: 50, y: 40, w: 300, h: 200 });
  });
  it('returns the area unchanged when the cut is empty', () => {
    const a = { x: 0, y: 700, w: 100, h: 100 };
    expect(clipArea(a, 1, vp)).toBe(a);
  });
});
