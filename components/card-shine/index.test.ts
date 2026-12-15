import { describe, expect, it } from 'vitest';
import { DEFAULT_FINISHES, SHINE_DEFAULTS, orbitAt, pointerVars, resolveFinish, rgbOf, settled, springStep } from './index.ts';

describe('card-shine pure helpers', () => {
  it('puts the pointer at the top-left on the extremes and at the centre on zero', () => {
    const m = SHINE_DEFAULTS.maxDeg;
    const tl = pointerVars(0, 0);
    expect([tl.x, tl.y, tl.fx, tl.fy]).toEqual([0, 0, 0, 0]);
    expect([tl.sx, tl.sy]).toEqual([SHINE_DEFAULTS.sheen.from, SHINE_DEFAULTS.sheen.from]);
    expect([tl.tiltX, tl.tiltY]).toEqual([m, -m]);
    const c = pointerVars(0.5, 0.5);
    expect([c.x, c.y, c.tiltX, c.tiltY, c.sx]).toEqual([50, 50, 0, 0, 50]);
    expect(c.shadowY).toBe(SHINE_DEFAULTS.shadow.base);
  });

  it('keeps the tilt within the maximum and clamps pointers outside the surface', () => {
    for (const [fx, fy] of [[-5, 9], [3, -2], [0.2, 0.9], [Number.NaN, 0.5], [1, 1]] as const) {
      const v = pointerVars(fx, fy, 7);
      expect(Math.abs(v.tiltX)).toBeLessThanOrEqual(7);
      expect(Math.abs(v.tiltY)).toBeLessThanOrEqual(7);
      expect(v.x).toBeGreaterThanOrEqual(0);
      expect(v.x).toBeLessThanOrEqual(100);
    }
  });

  it('keeps the idle orbit inside its box and moves it with the phase', () => {
    const { x, y } = SHINE_DEFAULTS.orbit;
    for (let t = 0; t < 60; t += 0.7) {
      const p = orbitAt(t, 0.4);
      expect(Math.abs(p.x - 50)).toBeLessThanOrEqual(x);
      expect(Math.abs(p.y - 50)).toBeLessThanOrEqual(y);
    }
    expect(orbitAt(3, 0)).not.toEqual(orbitAt(3, 1.5));
  });

  it('settles the spring on its target', () => {
    let s = { p: 0, v: 0 };
    for (let i = 0; i < 400 && !settled(s, 80); i++) s = springStep(s, 80);
    expect(settled(s, 80)).toBe(true);
  });

  it('degrades an unknown finish id to none, and none is built in', () => {
    expect(resolveFinish('nope')).toBeNull();
    expect(resolveFinish('none')).toBeNull();
    expect(resolveFinish(null)).toBeNull();
    expect(resolveFinish('toString')).toBeNull();
    expect(resolveFinish('holo')).toBe(DEFAULT_FINISHES['holo']);
  });

  it('gives each default finish its own resting intensity and idle light', () => {
    const all = Object.values(DEFAULT_FINISHES);
    expect(Object.keys(DEFAULT_FINISHES)).toEqual(['matte', 'satin', 'holo', 'prism', 'radiant', 'cosmic']);
    expect(new Set(all.map((f) => f.rest)).size).toBe(all.length);
    expect(new Set(all.map((f) => f.idle)).size).toBe(all.length);
  });

  it('reads hex colours', () => {
    expect(rgbOf('#fff')).toEqual([1, 1, 1]);
    expect(rgbOf('#000000')).toEqual([0, 0, 0]);
  });
});
