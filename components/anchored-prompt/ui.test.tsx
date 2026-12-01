import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AnchoredPrompt } from './ui.tsx';

const setup = (docked = false) => {
  const onDismiss = vi.fn();
  const card = document.createElement('div');
  document.body.append(card);
  card.getBoundingClientRect = () => ({ left: 400, top: 300, width: 100, height: 140, x: 400, y: 300, right: 500, bottom: 440, toJSON: () => ({}) });
  const r = render(<AnchoredPrompt target={() => card} docked={docked} onDismiss={onDismiss}><button>Play</button></AnchoredPrompt>);
  return { onDismiss, card, box: r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')! };
};

describe('AnchoredPrompt', () => {
  it('mounts beside the target, never on it', () => {
    const { box } = setup();
    const x = parseFloat(box.style.left);
    const y = parseFloat(box.style.top);
    expect(box.style.position).toBe('fixed');
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    expect(x < 500 && x + box.offsetWidth > 400 && y < 440 && y + box.offsetHeight > 300).toBe(false);
    expect(y).toBeLessThan(300);
  });
  it('dismisses on Esc and on a click outside, not inside', () => {
    const { box, card, onDismiss } = setup();
    fireEvent.pointerDown(box.firstElementChild!);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(card);
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
  it('Esc yields to an owner that handled it, and marks its own (K807)', () => {
    const { onDismiss } = setup();
    const outer = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener('keydown', outer, true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true }));
    document.removeEventListener('keydown', outer, true);
    expect(onDismiss).not.toHaveBeenCalled();
    const ev = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.dispatchEvent(ev);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(ev.defaultPrevented).toBe(true);
  });
  it('places again on a scroll of any element, and on a target or stage resize (K807)', () => {
    const { box, card } = setup();
    const before = box.style.top;
    card.getBoundingClientRect = () => ({ left: 400, top: 600, width: 100, height: 140, x: 400, y: 600, right: 500, bottom: 740, toJSON: () => ({}) });
    const inner = document.createElement('div');
    document.body.append(inner);
    inner.dispatchEvent(new Event('scroll'));
    expect(box.style.top).not.toBe(before);
  });
  it('stage mode measures from the offsetParent, border included (K807)', () => {
    const card = document.createElement('div');
    const stage = document.createElement('div');
    document.body.append(card, stage);
    const rect = (x: number, y: number, w: number, h: number) => () => ({ left: x, top: y, width: w, height: h, x, y, right: x + w, bottom: y + h, toJSON: () => ({}) });
    card.getBoundingClientRect = rect(400, 300, 100, 140);
    stage.getBoundingClientRect = rect(0, 0, 1000, 800);
    Object.defineProperty(stage, 'clientWidth', { value: 1000 });
    Object.defineProperty(stage, 'clientHeight', { value: 800 });
    const r = render(<AnchoredPrompt target={() => card} stage={() => stage}><button>Play</button></AnchoredPrompt>);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    const base = parseFloat(box.style.left);
    const zone = document.createElement('div');
    zone.getBoundingClientRect = rect(100, 50, 500, 400);
    Object.defineProperty(zone, 'clientLeft', { value: 3 });
    Object.defineProperty(zone, 'clientTop', { value: 2 });
    Object.defineProperty(box, 'offsetParent', { value: zone, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(parseFloat(box.style.left)).toBe(base - 103);
  });
  it('observes the target and stage, re-places when they resize, unobserves a replaced target, and cleans up on unmount (K807)', () => {
    const made: { cb: () => void; obs: Element[]; unobs: Element[]; disc: boolean }[] = [];
    vi.stubGlobal('ResizeObserver', class { o = { cb: () => {}, obs: [] as Element[], unobs: [] as Element[], disc: false }; constructor(cb: () => void) { this.o.cb = cb; made.push(this.o); } observe(e: Element) { this.o.obs.push(e); } unobserve(e: Element) { this.o.unobs.push(e); } disconnect() { this.o.disc = true; } });
    const mk = () => { const e = document.createElement('div'); document.body.append(e); e.getBoundingClientRect = () => ({ left: 400, top: 300, width: 100, height: 140, x: 400, y: 300, right: 500, bottom: 440, toJSON: () => ({}) }); return e; };
    const a = mk(), b = mk(), stage = mk();
    let cur = a;
    const ui = <AnchoredPrompt target={() => cur} stage={() => stage}><button>Play</button></AnchoredPrompt>;
    const r = render(ui);
    const o = made[0]!;
    expect(o.obs).toContain(a);
    expect(o.obs).toContain(stage);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    box.style.top = 'x';
    o.cb();
    expect(box.style.top).not.toBe('x');
    cur = b;
    r.rerender(<AnchoredPrompt target={() => cur} stage={() => stage}><button>Play</button></AnchoredPrompt>);
    expect(o.unobs).toContain(a);
    expect(o.obs).toContain(b);
    const rm = vi.spyOn(window, 'removeEventListener');
    r.unmount();
    expect(o.disc).toBe(true);
    expect(rm).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    vi.unstubAllGlobals();
  });
  it('docked renders in place with no positioning', () => {
    const { box } = setup(true);
    expect(box.style.position).toBe('');
    expect(box.style.left).toBe('');
    expect(box.textContent).toBe('Play');
  });
  it('an array target is placed clear of both; a press on the second does not dismiss (K809)', () => {
    const mk = (l: number) => {
      const e = document.createElement('div');
      document.body.append(e);
      e.getBoundingClientRect = () => ({ left: l, top: 100, width: 400, height: 500, x: l, y: 100, right: l + 400, bottom: 600, toJSON: () => ({}) });
      return e;
    };
    const a = mk(0), b = mk(600);
    const w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, h = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 150 });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 200 });
    const onDismiss = vi.fn();
    const r = render(<AnchoredPrompt target={() => [a, null as unknown as Element, b]} onDismiss={onDismiss}><button>Go</button></AnchoredPrompt>);
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', w);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', h);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    const x = parseFloat(box.style.left), y = parseFloat(box.style.top);
    for (const l of [0, 600]) expect(x < l + 400 && x + 150 > l && y < 600 && y + 200 > 100).toBe(false);
    fireEvent.pointerDown(b);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
