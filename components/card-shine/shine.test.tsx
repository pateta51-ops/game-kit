import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHINE_DEFAULTS } from './index.ts';
import { bindShine, type ShineOptions } from './shine.ts';
import { ShineSurface } from './ui.tsx';

let frames: Map<number, FrameRequestCallback>;
let reduced: boolean;
let mqChange: (() => void) | null;
let mqAdd: ReturnType<typeof vi.fn<(t: string, cb: () => void) => void>>;
let mqRemove: ReturnType<typeof vi.fn>;
let ioCallback: ((e: { isIntersecting: boolean }[]) => void) | null;
let ioDisconnect: ReturnType<typeof vi.fn<() => void>>;
let hidden: boolean;
let el: HTMLElement;
const nextFrame = (ts: number): number => {
  const all = [...frames];
  frames.clear();
  act(() => { for (const [, cb] of all) cb(ts); });
  return all.length;
};
const v = (n: string): string => el.style.getPropertyValue(`--shine-${n}`);

beforeEach(() => {
  frames = new Map();
  reduced = false;
  hidden = false;
  mqChange = null;
  mqAdd = vi.fn<(t: string, cb: () => void) => void>((_t, cb) => { mqChange = cb; });
  mqRemove = vi.fn();
  ioCallback = null;
  ioDisconnect = vi.fn<() => void>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => { frames.delete(n); });
  vi.stubGlobal('matchMedia', () => ({ get matches() { return reduced; }, addEventListener: mqAdd, removeEventListener: mqRemove }));
  vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof ioCallback) { ioCallback = cb; } observe() {} disconnect() { ioDisconnect(); } });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  el = document.createElement('div');
  document.body.append(el);
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 140 } as DOMRect);
});
afterEach(() => { for (const b of bound.splice(0)) b.destroy(); vi.unstubAllGlobals(); vi.restoreAllMocks(); el.remove(); });

function ptr(type: string, x: number, y: number, init: { pointerType?: string; pointerId?: number; isPrimary?: boolean; buttons?: number } = {}, target: EventTarget = el): MouseEvent {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  for (const [k, val] of Object.entries({ pointerType: 'mouse', pointerId: 1, isPrimary: true, ...init })) Object.defineProperty(e, k, { value: val });
  act(() => { target.dispatchEvent(e); });
  return e;
}
const key = (type: string, k: string, repeat = false) => act(() => { el.dispatchEvent(new KeyboardEvent(type, { key: k, repeat, bubbles: true, cancelable: true })); });
const bound: { destroy(): void }[] = [];
const bind = (o: Partial<ShineOptions> = {}) => { const b = bindShine(el, { finish: 'holo', speed: 1, ...o }); bound.push(b); return b; };

describe('card-shine bindShine reduced motion (kit withReducedMotion / prefersReducedMotion)', () => {
  it('requests no frame, keeps tilt 0 and still moves the light once per event', () => {
    reduced = true;
    const b = bind({ idle: true });
    expect(frames.size).toBe(0);
    expect(el.hasAttribute('data-shine-idle')).toBe(false);
    ptr('pointermove', 0, 0);
    expect(frames.size).toBe(0);
    expect(v('tilt-x')).toBe('0deg');
    expect(v('tilt-y')).toBe('0deg');
    expect(v('x')).toBe('0%');
    expect(v('light')).toBe('1');
    b.destroy();
  });

  it.each([0, 'instant'] as const)('speed %s is still', (speed) => {
    bind({ speed, idle: true });
    ptr('pointermove', 100, 140);
    expect(frames.size).toBe(0);
    expect(v('tilt-y')).toBe('0deg');
  });

  it('follows the media query live', () => {
    bind({ idle: true });
    expect(el.hasAttribute('data-shine-idle')).toBe(true);
    reduced = true;
    act(() => { mqChange?.(); });
    expect(el.hasAttribute('data-shine-idle')).toBe(false);
    expect(frames.size).toBe(0);
    reduced = false;
    act(() => { mqChange?.(); });
    expect(el.hasAttribute('data-shine-idle')).toBe(true);
    expect(frames.size).toBe(1);
  });

  it('reads not reduced when matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined);
    bind({ idle: true });
    expect(el.hasAttribute('data-shine-idle')).toBe(true);
  });
});

describe('card-shine bindShine pointer', () => {
  it('writes rest on mount and tilts toward a corner over frames, then mouse leave resets', () => {
    bind();
    expect(v('tilt-x')).toBe('0deg');
    expect(v('x')).toBe('50%');
    expect(v('light')).toBe('0');
    ptr('pointermove', 0, 0);
    for (let i = 0; i < 120 && frames.size; i++) nextFrame(i * 40);
    expect(v('x')).toBe('0%');
    expect(v('sx')).toBe(`${String(SHINE_DEFAULTS.sheen.from)}%`);
    expect(v('tilt-x')).toBe(`${String(SHINE_DEFAULTS.maxDeg)}deg`);
    expect(v('tilt-y')).toBe(`${String(-SHINE_DEFAULTS.maxDeg)}deg`);
    expect(el.hasAttribute('data-shine-inspecting')).toBe(true);
    ptr('pointerleave', 0, 0);
    for (let i = 200; i < 400 && frames.size; i++) nextFrame(i * 40);
    expect(v('tilt-x')).toBe('0deg');
    expect(v('light')).toBe('0');
    expect(el.hasAttribute('data-shine-inspecting')).toBe(false);
  });

  it('does not reset on a touch leave while captured, and resets on pointerup', () => {
    const capture = vi.fn();
    (el as unknown as { setPointerCapture: unknown }).setPointerCapture = capture;
    bind();
    ptr('pointerdown', 10, 10, { pointerType: 'touch', pointerId: 7 });
    expect(capture).toHaveBeenCalledWith(7);
    ptr('pointerdown', 90, 90, { pointerType: 'touch', pointerId: 8 });
    ptr('pointerleave', 10, 10, { pointerType: 'touch', pointerId: 7 });
    expect(el.hasAttribute('data-shine-inspecting')).toBe(true);
    ptr('pointermove', 20, 20, { pointerType: 'touch', pointerId: 8 });
    ptr('pointerup', 20, 20, { pointerType: 'touch', pointerId: 7 });
    for (let i = 0; i < 300 && frames.size; i++) nextFrame(i * 40);
    expect(el.hasAttribute('data-shine-inspecting')).toBe(false);
  });

  it('stops pointer events from reaching the parent', () => {
    const seen = vi.fn();
    document.body.addEventListener('pointermove', seen);
    bind();
    ptr('pointermove', 5, 5);
    expect(seen).not.toHaveBeenCalled();
    document.body.removeEventListener('pointermove', seen);
  });

  it('suppresses the click after a press that moved, and activates once for a still press', () => {
    const onActivate = vi.fn();
    (el as unknown as { setPointerCapture: unknown }).setPointerCapture = vi.fn();
    bind({ onActivate });
    ptr('pointerdown', 10, 10, { pointerType: 'touch' });
    ptr('pointermove', 40, 40, { pointerType: 'touch' });
    ptr('pointerup', 40, 40, { pointerType: 'touch' });
    act(() => { el.click(); });
    expect(onActivate).not.toHaveBeenCalled();
    ptr('pointerdown', 10, 10, { pointerType: 'touch' });
    ptr('pointerup', 10, 10, { pointerType: 'touch' });
    act(() => { el.click(); });
    expect(onActivate).toHaveBeenCalledTimes(1);
  });
});

describe('card-shine bindShine keyboard', () => {
  it('Enter ignores repeat; Space fires on keyup', () => {
    const onActivate = vi.fn();
    bind({ onActivate });
    key('keydown', 'Enter');
    key('keydown', 'Enter', true);
    expect(onActivate).toHaveBeenCalledTimes(1);
    key('keydown', ' ');
    expect(onActivate).toHaveBeenCalledTimes(1);
    key('keyup', ' ');
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('arrows move the light one step and clamp; Escape and Home reset; blur to outside resets', () => {
    reduced = true;
    bind();
    key('keydown', 'ArrowRight');
    expect(v('x')).toBe(`${String(50 + SHINE_DEFAULTS.keyStep)}%`);
    for (let i = 0; i < 10; i++) key('keydown', 'ArrowRight');
    expect(v('x')).toBe('100%');
    key('keydown', 'Escape');
    expect(v('x')).toBe('50%');
    expect(v('light')).toBe('0');
    key('keydown', 'ArrowUp');
    expect(v('y')).toBe(`${String(50 - SHINE_DEFAULTS.keyStep)}%`);
    key('keydown', 'Home');
    expect(v('y')).toBe('50%');
    key('keydown', 'ArrowDown');
    act(() => { el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })); });
    expect(v('y')).toBe('50%');
  });
});

describe('card-shine bindShine idle and pausing', () => {
  it('hidden document schedules no frame and rests', () => {
    hidden = true;
    bind({ idle: true });
    expect(frames.size).toBe(0);
    expect(el.hasAttribute('data-shine-idle')).toBe(false);
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(frames.size).toBe(1);
  });

  it('stops idle frames when off screen and restarts them on return', () => {
    bind({ idle: true });
    nextFrame(0);
    expect(frames.size).toBe(1);
    act(() => { ioCallback?.([{ isIntersecting: false }]); });
    expect(frames.size).toBe(0);
    nextFrame(100);
    expect(frames.size).toBe(0);
    act(() => { ioCallback?.([{ isIntersecting: true }]); });
    expect(frames.size).toBe(1);
  });

  it('idle moves the light and paints no more often than its cap', () => {
    const set = vi.spyOn(el.style, 'setProperty');
    bind({ idle: true, phase: 1 });
    set.mockClear();
    for (let t = 0; t <= 400; t += 8) nextFrame(t);
    const paints = set.mock.calls.filter(([n]) => n === '--shine-x').length;
    expect(paints).toBeLessThanOrEqual(Math.floor(400 / SHINE_DEFAULTS.frameMs.idle) + 1);
    expect(paints).toBeGreaterThan(5);
    expect(v('x')).not.toBe('50%');
  });

  it('active paints no more often than its cap', () => {
    bind();
    const set = vi.spyOn(el.style, 'setProperty');
    ptr('pointermove', 0, 0);
    set.mockClear();
    for (let t = 0; t <= 400; t += 8) nextFrame(t);
    const paints = set.mock.calls.filter(([n]) => n === '--shine-x').length;
    expect(paints).toBeGreaterThanOrEqual(1);
    expect(paints).toBeLessThanOrEqual(Math.floor(400 / SHINE_DEFAULTS.frameMs.active) + 1);
  });

  it('destroy removes every listener, cancels the frame and clears the idle mark', () => {
    const add = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const remove = vi.spyOn(EventTarget.prototype, 'removeEventListener');
    const b = bind({ idle: true });
    expect(frames.size).toBe(1);
    b.destroy();
    expect(frames.size).toBe(0);
    expect(el.hasAttribute('data-shine-idle')).toBe(false);
    const pairs = add.mock.calls.map(([type, fn], i) => [add.mock.contexts[i], type, fn] as const);
    expect(pairs.length).toBeGreaterThan(8);
    for (const [target, type, fn] of pairs) {
      expect(remove.mock.calls.some(([t, f], i) => remove.mock.contexts[i] === target && t === type && f === fn)).toBe(true);
    }
    expect(mqRemove).toHaveBeenCalledTimes(mqAdd.mock.calls.length);
    expect(ioDisconnect).toHaveBeenCalled();
  });
});

describe('card-shine ShineSurface', () => {
  it('is a button with onActivate, else a group; draws layers only for a known finish', () => {
    const a = render(<ShineSurface finish="holo" label="Card" onActivate={() => undefined}><b>face</b></ShineSurface>);
    expect(a.getByRole('button', { name: 'Card' })).toHaveAttribute('tabindex', '0');
    expect(a.container.querySelector('canvas')).not.toBeNull();
    a.unmount();
    const b = render(<ShineSurface finish="missing" label="Plain"><b>face</b></ShineSurface>);
    expect(b.getByRole('group', { name: 'Plain' })).toBeInTheDocument();
    expect(b.container.querySelector('canvas')).toBeNull();
    expect(b.container.querySelector('[data-part="shine-face"]')).toHaveTextContent('face');
  });
});
