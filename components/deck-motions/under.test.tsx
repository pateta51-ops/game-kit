import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dealFrom, finishDeckMotions, planDeal, type Move } from './ui.ts';

const box = (left: number) => new DOMRect(left, 0, 80, 112);
const pile = () => document.querySelector<HTMLElement>('[data-pile]')!;
const source = () => document.querySelector<HTMLElement>('#source')!;
const move = (id = 'a'): Move => ({ id, dir: 'in', pile: 'deck', at: source, faceDown: false, under: true });
const stands = () => [...document.querySelectorAll<HTMLElement>('[data-motion-standin]')];
const calls: { frames: Keyframe[]; timing: KeyframeAnimationOptions }[] = [];
const layer = (card: HTMLElement) => {
  for (let el: HTMLElement | null = card; el; el = el.parentElement) {
    if (el.style.zIndex && el.style.zIndex !== 'auto') return Number(el.style.zIndex);
  }
  throw new Error('Missing card layer');
};

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  document.body.innerHTML = '<main><div id="source"></div><div data-pile="deck" style="position:relative;z-index:7"><i></i></div></main>';
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute('data-motion-standin')) return box(Number.parseFloat(this.style.transform.split('translate(')[1] ?? '0'));
    return box(this === source() ? -240 : 0);
  });
  HTMLElement.prototype.animate = function (frames: Keyframe[], timing: KeyframeAnimationOptions) {
    calls.push({ frames, timing });
    let finish!: () => void;
    const finished = new Promise<void>((r) => { finish = r; });
    window.setTimeout(finish, Number(timing.duration) + (timing.delay ?? 0));
    return { finished, finish, cancel: finish } as unknown as Animation;
  };
});

afterEach(() => {
  finishDeckMotions();
  vi.restoreAllMocks();
  vi.useRealTimers();
  calls.length = 0;
});

it('withdraws over the document and clips both sides against the pile on return', async () => {
  const zone = pile().parentElement!;
  Object.assign(zone.style, { overflow: 'hidden', transform: 'translateZ(0)' });
  source().getBoundingClientRect = () => box(0);
  const lift = vi.fn();
  const d = dealFrom([{ ...move(), faceDown: true }], { lift });
  expect(stands()).toHaveLength(2);
  for (const card of stands()) expect(layer(card)).toBeGreaterThan(7);
  await vi.advanceTimersByTimeAsync(259);
  expect(lift).not.toHaveBeenCalled();
  for (const card of stands()) expect(card.parentElement?.parentElement === document.body).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(lift).toHaveBeenCalledExactlyOnceWith(pile(), 1);
  await vi.advanceTimersByTimeAsync(250);
  expect(stands()).toHaveLength(4);
  expect(zone.querySelectorAll('[data-motion-standin]')).toHaveLength(2);
  for (const card of stands()) {
    const carrier = card.parentElement!;
    if (zone.contains(card)) {
      expect(layer(card)).toBeLessThan(7);
      expect(carrier.style.clipPath).toMatch(/^polygon\(/);
    } else {
      expect(carrier.parentElement).toBe(document.body);
      expect(carrier.style.clipPath).toContain('evenodd');
    }
  }
  await vi.runAllTimersAsync();
  await d.done;
  expect(document.querySelector('[data-motion-standin], [data-motion-under]')).toBeNull();
});

it('flies over the document from the table, then lands below the pile even without a lift', async () => {
  const d = dealFrom([move()]);
  expect(stands()).toHaveLength(1);
  expect(stands()[0]!.closest('[data-motion-under]')?.parentElement === document.body).toBe(true);
  await vi.advanceTimersByTimeAsync(770);
  expect(stands()[0]!.closest('[data-motion-under]')?.parentElement).toBe(pile().parentElement);
  expect(layer(stands()[0]!)).toBeLessThan(7);
  await vi.runAllTimersAsync();
  await d.done;
  expect(stands()).toHaveLength(0);
});

it('plays every phase from the second withdrawal when the first settle runs late', async () => {
  source().getBoundingClientRect = () => box(0);
  const lifts: number[] = [];
  const lands: number[] = [];
  const d = dealFrom([move(), move('b')], { lift: () => {
    lifts.push(Date.now());
    return { settle() {
      lands.push(Date.now());
      if (lands.length === 1) return new Promise<void>(r => window.setTimeout(r, 600));
      return undefined;
    } };
  } });
  await vi.runAllTimersAsync();
  await d.done;
  expect(lifts).toEqual([260, 1370 + 260]);
  expect(lands).toEqual([770, 1370 + 770]);
  expect(Date.now()).toBe(d.plan.total + 300);
});

it('lifts, slides and settles each incoming card in order within its planned time', async () => {
  const log: [string, number][] = [];
  const record = (event: string) => { log.push([event, Date.now()]); };
  const moves = [move(), move('b')];
  const plan = planDeal(moves, { speed: 2, dealMs: 400 });
  const d = dealFrom(moves, { speed: 2, dealMs: 400, onCardStart: (_i, id) => record(id),
    lift: (_pile, speed) => {
      record('lift');
      return { settle() {
        record('settle');
        return new Promise<void>((r) => window.setTimeout(() => { record('settled'); r(); }, 300 * speed));
      } };
    },
  });
  void d.done.then(() => record('done'));
  await vi.runAllTimersAsync();
  expect(log).toEqual([['a', 0], ['lift', 0], ['settle', 1300], ['settled', 1900], ['b', 1900], ['lift', 1900], ['settle', 3200], ['settled', 3800], ['done', 3800]]);
  expect(d.plan).toEqual(plan);
  expect(plan.total).toBe(log.at(-1)![1]);
  expect(plan.shuffleAt).toBe(plan.total);
});

it('lands at once at speed zero and lifts only at animated speed', async () => {
  const lift = vi.fn();
  const start = vi.fn();
  const moves = [move(), move('b')];
  const d = dealFrom(moves, { speed: 0, lift, onCardStart: start });
  await d.done;
  expect(d.plan.total).toBe(0);
  expect(start.mock.calls).toEqual([[0, 'a'], [1, 'b']]);
  expect([stands().length, calls.length, lift.mock.calls.length]).toEqual([0, 0, 0]);
  dealFrom(moves, { lift });
  expect(lift).toHaveBeenCalledOnce();
});

it('preserves the ordinary incoming plan, stand-in and keyframes byte for byte', async () => {
  const ordinary: Move = { id: 'a', dir: 'in', pile: 'deck', at: source, faceDown: false };
  const lift = vi.fn();
  const d = dealFrom([ordinary], { lift });
  expect(JSON.stringify(d.plan)).toBe('{"timed":[{"move":{"id":"a","dir":"in","pile":"deck","faceDown":false},"delay":0,"ms":520,"lift":1,"vanish":false}],"shuffling":[],"shuffleAt":520,"dealAt":0,"total":520}');
  expect(stands()[0]!.outerHTML).toBe('<div id="source" data-motion-standin="" style="position: fixed; left: 0px; top: 0px; width: 80px; height: 112px; margin: 0px; pointer-events: none; z-index: 1000;" aria-hidden="true"></div>');
  expect(JSON.stringify(calls)).toBe('[{"frames":[{"transform":"translate(-240px, 0px) scale(1, 1)","offset":0},{"transform":"translate(0px, 0px) scale(1, 1)","offset":1}],"timing":{"duration":520,"delay":0,"fill":"both","easing":"ease-in-out"}}]');
  expect(lift).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  await d.done;
  expect(planDeal([move()]).total).toBeGreaterThan(d.plan.total);
});

it.each(['abort', 'finish'])('releases the active lift and skips queued lifts on %s', async (how) => {
  const ac = new AbortController();
  const end = vi.fn();
  const settle = vi.fn();
  const lift = vi.fn(() => ({ settle, end }));
  const d = dealFrom([move(), move('b')], { lift, signal: ac.signal });
  if (how === 'abort') ac.abort();
  else finishDeckMotions();
  await d.done;
  expect(stands()).toHaveLength(0);
  await vi.runAllTimersAsync();
  expect(lift).toHaveBeenCalledOnce();
  expect(end).toHaveBeenCalledOnce();
});

it('cleans up the pile and queued card if settling rejects', async () => {
  const end = vi.fn();
  const lift = vi.fn(() => ({ settle: () => Promise.reject(new Error('settle interrupted')), end }));
  const d = dealFrom([move(), move('b')], { lift });
  const rejected = expect(d.done).rejects.toThrow('settle interrupted');
  await vi.runAllTimersAsync();
  await rejected;
  expect(stands()).toHaveLength(0);
  expect(end).toHaveBeenCalledOnce();
  expect(lift).toHaveBeenCalledOnce();
});

it('keeps a leaf pile as the destination when its face clone also carries the pile id', async () => {
  const deck = pile();
  deck.replaceChildren();
  const m: Move = { ...move(), at: 'deck' };
  const lift = vi.fn();
  const d = dealFrom([m, { ...m, id: 'b' }], { lift });
  await vi.runAllTimersAsync();
  await d.done;
  expect(lift.mock.calls.map(([el]) => el === deck)).toEqual([true, true]);
});
