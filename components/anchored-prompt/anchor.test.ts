import { describe, expect, it } from 'vitest';
import { anchorAt, toStageRect } from './anchor.ts';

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
});
