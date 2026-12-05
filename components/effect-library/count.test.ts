// Count-up with a hand-driven clock: the shown number moves, the stored one is never written.
import { describe, expect, it } from 'vitest';
import type { Speed } from '../motion-frame/index.ts';
import { countAt, countUp } from './count.ts';

function clock() {
  let q: ((now: number) => void)[] = [];
  let t = 0;
  let cancelled = 0;
  return {
    frame: (f: (now: number) => void): number => q.push(f),
    cancel: (): void => {
      cancelled += 1;
    },
    now: (): number => t,
    cancelled: (): number => cancelled,
    waiting: (): number => q.length,
    step(ms: number): void {
      t += ms;
      const run = q;
      q = [];
      run.forEach((f) => {
        f(t);
      });
    },
  };
}

describe('count-up', () => {
  it('countAt eases out from `from` to the value and clamps', () => {
    expect([countAt(40, 0), countAt(40, 0.5), countAt(40, 1), countAt(40, 2), countAt(40, -1)]).toEqual([0, 35, 40, 40, 0]);
    expect([countAt(10, 0, 20), countAt(10, 1, 20)]).toEqual([20, 10]);
  });
  it.each([false, true])('shows every number from 0 to 21 (late frame: %s)', (late) => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 21, ms: 700, speed: () => 1, show: (n) => shown.push(n), ...c });
    expect(shown).toEqual([0]);
    for (let i = 0; i < 42; i++) c.step(i === 1 && late ? 50 : 1000 / 60);
    expect(shown).toEqual(Array.from({ length: 22 }, (_, i) => i));
    expect(c.waiting()).toBe(0);
  });
  it('shows all 101 values, continuing past the duration at one number per frame', () => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 100, speed: () => 1, show: (n) => shown.push(n), ...c });
    for (let i = 1; i <= 100; i++) {
      c.step(1000 / 60);
      expect(shown.at(-1)).toBe(i);
    }
    c.step(1000 / 60);
    expect(shown).toEqual(Array.from({ length: 101 }, (_, i) => i));
    expect(c.waiting()).toBe(0);
  });
  it('the speed factor scales the time', () => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 1, ms: 1000, speed: () => 0.5, show: (n) => shown.push(n), ...c });
    c.step(100);
    expect(shown.at(-1)).toBe(0);
    c.step(10);
    expect(shown).toEqual([0, 1]);
  });
  it('shows 0 and 1 once each for a count of one', () => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 1, speed: () => 1, show: (n) => shown.push(n), ...c });
    for (let i = 0; i < 45; i++) c.step(1000 / 60);
    expect(shown).toEqual([0, 1]);
    expect(c.waiting()).toBe(0);
  });
  it('motion Off: the value at once and no frame asked', () => {
    for (const s of ['instant', 0, -1] as Speed[]) {
      const c = clock();
      const shown: number[] = [];
      countUp({ value: 9, speed: () => s, show: (n) => shown.push(n), ...c })();
      expect([shown, c.waiting()]).toEqual([[9], 0]);
    }
  });
  it('motion going Off half way ends the count on the value', () => {
    const c = clock();
    const shown: number[] = [];
    let s: Speed = 1;
    countUp({ value: 40, speed: () => s, show: (n) => shown.push(n), ...c });
    c.step(100);
    s = 'instant';
    c.step(16);
    c.step(16);
    expect([shown, c.waiting()]).toEqual([[0, 1, 40], 0]);
  });
  it('stop jumps to the value once; later frames and stops show nothing more', () => {
    const c = clock();
    const shown: number[] = [];
    const stop = countUp({ value: 40, speed: () => 1, show: (n) => shown.push(n), ...c });
    c.step(100);
    stop();
    stop();
    c.step(100);
    expect(shown).toEqual([0, 1, 40]);
    expect(c.cancelled()).toBe(1);
  });
  it('nothing to count, or no frames to count on: the value at once', () => {
    const shown: number[] = [];
    countUp({ value: 5, from: 5, speed: () => 1, show: (n) => shown.push(n), ...clock() });
    countUp({ value: 0, speed: () => 1, show: (n) => shown.push(n), ...clock() });
    countUp({ value: 7, speed: () => 1, show: (n) => shown.push(n) });
    expect(shown).toEqual([5, 0, 7]);
  });
  it('counts down too', () => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 1, from: 5, ms: 100, speed: () => 1, show: (n) => shown.push(n), ...c });
    for (let i = 0; i < 5; i++) c.step(50);
    expect(shown).toEqual([5, 4, 3, 2, 1]);
  });
  it.each([
    { from: 0, value: NaN },
    { from: NaN, value: 1 },
    { from: 0, value: Infinity },
    { from: Infinity, value: 1 },
  ])('shows $value at once with no frame from $from', ({ from, value }) => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value, from, speed: () => 1, show: (n) => shown.push(n), ...c });
    expect([shown, c.waiting()]).toEqual([[value], 0]);
  });
  it.each([
    [9007199254740992, [9007199254740992]],
    [9007199254740990, [9007199254740990, 9007199254740991, 9007199254740992]],
  ] as const)('finishes after the duration if a step from %s cannot advance', (from, beforeFinish) => {
    const c = clock();
    const shown: number[] = [];
    const value = 9007199254740994;
    countUp({ value, from, ms: 100, speed: () => 1, show: (n) => shown.push(n), ...c });
    c.step(50);
    expect(c.waiting()).toBe(1);
    for (let i = 0; i < 3; i++) c.step(50);
    expect([shown, c.waiting()]).toEqual([[...beforeFinish, value], 0]);
  });
  it('ends exactly on a fractional destination', () => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 2.4, from: 2.25, ms: 100, speed: () => 1, show: (n) => shown.push(n), ...c });
    c.step(50);
    expect(shown).toEqual([2.25]);
    c.step(50);
    expect([shown, c.waiting()]).toEqual([[2.25, 2.4], 0]);
  });
  it('steps from a fractional start to the next whole number', () => {
    const c = clock();
    const shown: number[] = [];
    countUp({ value: 5, from: 2.8, ms: 100, speed: () => 1, show: (n) => shown.push(n), ...c });
    for (let i = 0; i < 3; i++) c.step(100);
    expect([shown, c.waiting()]).toEqual([[2.8, 3, 4, 5], 0]);
  });
  it('writes nothing when stopped after natural completion', () => {
    const c = clock();
    const shown: number[] = [];
    const stop = countUp({ value: 1, ms: 100, speed: () => 1, show: (n) => shown.push(n), ...c });
    c.step(100);
    stop();
    expect([shown, c.waiting()]).toEqual([[0, 1], 0]);
  });
});
