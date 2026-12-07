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
    const r = render(<AnchoredPrompt target={() => [a, null, b]} onDismiss={onDismiss}><button>Go</button></AnchoredPrompt>);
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
  it('track re-places every frame after a transform move, stops when closed (K811)', () => {
    let q: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { q.push(f); return q.length; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { q[id - 1] = () => {}; });
    const frame = () => { const l = q; q = []; l.forEach((f) => f()); };
    const card = document.createElement('div');
    document.body.append(card);
    let top = 300;
    card.getBoundingClientRect = () => ({ left: 400, top, width: 100, height: 140, x: 400, y: top, right: 500, bottom: top + 140, toJSON: () => ({}) });
    const ref: { current: (() => void) | null } = { current: null };
    const r = render(<AnchoredPrompt target={() => card} track replaceRef={ref}><button>Play</button></AnchoredPrompt>);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    const before = box.style.top;
    top = 500;
    frame();
    expect(box.style.top).not.toBe(before);
    const mid = box.style.top;
    r.rerender(<AnchoredPrompt target={() => card} track={false} replaceRef={ref}><button>Play</button></AnchoredPrompt>);
    top = 100;
    q = q.filter((f) => f.toString() !== '() => {}');
    frame();
    expect(q.length).toBe(0);
    expect(box.style.top).toBe(mid);
    r.rerender(<AnchoredPrompt target={() => card} track replaceRef={ref}><button>Play</button></AnchoredPrompt>);
    expect(q.length).toBe(1);
    r.unmount();
    frame();
    expect(q.length).toBe(0);
    expect(ref.current).toBeNull();
    vi.unstubAllGlobals();
  });
  it('replaceRef re-places without track (K811)', () => {
    const card = document.createElement('div');
    document.body.append(card);
    let top = 300;
    card.getBoundingClientRect = () => ({ left: 400, top, width: 100, height: 140, x: 400, y: top, right: 500, bottom: top + 140, toJSON: () => ({}) });
    const ref: { current: (() => void) | null } = { current: null };
    const r = render(<AnchoredPrompt target={() => card} replaceRef={ref}><button>Play</button></AnchoredPrompt>);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    const before = box.style.top;
    top = 500;
    ref.current!();
    expect(box.style.top).not.toBe(before);
  });
  it('keepClear and sides reach the placing (K811)', () => {
    const mk = (l: number, t: number, w: number, h: number) => { const e = document.createElement('div'); document.body.append(e); e.getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h, x: l, y: t, right: l + w, bottom: t + h, toJSON: () => ({}) }); return e; };
    const card = mk(400, 300, 100, 140), other = mk(380, 100, 140, 190);
    const wd = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, hd = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 150 });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 100 });
    const r = render(<AnchoredPrompt target={() => card} sides={['right']} keepClear={() => [other]}><button>Go</button></AnchoredPrompt>);
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', wd);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', hd);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    expect(parseFloat(box.style.left)).toBeGreaterThanOrEqual(508);
  });
  it('keepClear alone moves the box off the other element (K811)', () => {
    const mk = (l: number, t: number, w: number, h: number) => { const e = document.createElement('div'); document.body.append(e); e.getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h, x: l, y: t, right: l + w, bottom: t + h, toJSON: () => ({}) }); return e; };
    const card = mk(400, 300, 100, 140), other = mk(380, 160, 140, 120);
    const wd = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, hd = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 150 });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 100 });
    const place = (kc: boolean) => { const r = render(<AnchoredPrompt target={() => card} {...(kc ? { keepClear: () => [other] } : {})}><button>Go</button></AnchoredPrompt>); const b = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!; const o = { x: parseFloat(b.style.left), y: parseFloat(b.style.top) }; r.unmount(); return o; };
    const without = place(false), withKc = place(true);
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', wd);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', hd);
    const hits = (a: { x: number; y: number }) => a.x < 520 && a.x + 150 > 380 && a.y < 280 && a.y + 100 > 160;
    expect(hits(without)).toBe(true);
    expect(hits(withKc)).toBe(false);
  });
  const mk = (l: number, t: number, w: number, h: number) => { const e = document.createElement('div'); document.body.append(e); e.getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h, x: l, y: t, right: l + w, bottom: t + h, toJSON: () => ({}) }); return e; };
  const sized = () => {
    const wd = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, hd = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 150 });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 100 });
    return () => { Object.defineProperty(HTMLElement.prototype, 'offsetWidth', wd); Object.defineProperty(HTMLElement.prototype, 'offsetHeight', hd); };
  };
  it('onCovers gives the covered elements, once per change, back to clear included, not on an unchanged re-place or every frame (K818)', () => {
    const restore = sized();
    const card = mk(400, 300, 100, 140), ring = [mk(380, 100, 140, 190), mk(380, 450, 140, 190), mk(100, 300, 290, 140), mk(510, 300, 390, 140)];
    const onCovers = vi.fn(), replaceRef: { current: (() => void) | null } = { current: null };
    const ui = (kc: Element[]) => <AnchoredPrompt target={() => card} keepClear={() => kc} onCovers={onCovers} replaceRef={replaceRef} track><button>Go</button></AnchoredPrompt>;
    const r = render(ui(ring));
    expect(onCovers).toHaveBeenCalledTimes(1);
    expect((onCovers.mock.calls[0]![0] as Element[]).length).toBeGreaterThan(0);
    expect(ring).toEqual(expect.arrayContaining(onCovers.mock.calls[0]![0] as Element[]));
    r.rerender(ui(ring)); replaceRef.current!();
    expect(onCovers).toHaveBeenCalledTimes(1);
    r.rerender(ui([]));
    expect(onCovers).toHaveBeenCalledTimes(2);
    expect(onCovers).toHaveBeenLastCalledWith([]);
    replaceRef.current!();
    expect(onCovers).toHaveBeenCalledTimes(2);
    restore();
  });
  it('onCovers: same index, different element fires (K818)', () => {
    const restore = sized();
    const card = mk(400, 300, 100, 140), ring = [mk(380, 100, 140, 190), mk(380, 450, 140, 190), mk(100, 300, 290, 140), mk(510, 300, 390, 140)];
    const twin = ring.map((e) => { const n = document.createElement('div'); document.body.append(n); n.getBoundingClientRect = () => e.getBoundingClientRect(); return n; });
    const onCovers = vi.fn();
    const ui = (kc: Element[]) => <AnchoredPrompt target={() => card} keepClear={() => kc} onCovers={onCovers}><button>Go</button></AnchoredPrompt>;
    const r = render(ui(ring));
    const first = onCovers.mock.calls[0]![0] as Element[];
    const i = (ring as Element[]).indexOf(first[0]!);
    r.rerender(ui(twin));
    expect(onCovers).toHaveBeenCalledTimes(2);
    expect(onCovers.mock.calls[1]![0]).toContain(twin[i]);
    expect(onCovers.mock.calls[1]![0]).not.toContain(ring[i]);
    restore();
  });
  it('onCovers([]) once when the box stops being placed: docked, and unmount (K818)', () => {
    const restore = sized();
    const card = mk(400, 300, 100, 140), ring = [mk(380, 100, 140, 190), mk(380, 450, 140, 190), mk(100, 300, 290, 140), mk(510, 300, 390, 140)];
    const onCovers = vi.fn();
    const ui = (docked: boolean) => <AnchoredPrompt target={() => card} keepClear={() => ring} onCovers={onCovers} docked={docked}><button>Go</button></AnchoredPrompt>;
    const r = render(ui(false));
    expect(onCovers).toHaveBeenCalledTimes(1);
    r.rerender(ui(true));
    expect(onCovers).toHaveBeenCalledTimes(2);
    expect(onCovers).toHaveBeenLastCalledWith([]);
    r.rerender(ui(false));
    expect(onCovers).toHaveBeenCalledTimes(3);
    r.unmount();
    expect(onCovers).toHaveBeenCalledTimes(4);
    expect(onCovers).toHaveBeenLastCalledWith([]);
    restore();
  });
});

describe('clipToWindow (K882)', () => {
  const rect = (x: number, y: number, w: number, h: number) => () => ({ left: x, top: y, width: w, height: h, x, y, right: x + w, bottom: y + h, toJSON: () => ({}) });
  // window 1000x800 (client px, scrollbars excluded), box 200x100 in stage units
  const run = (stageR: [number, number, number, number], stageC: [number, number], card: [number, number], opt: { clip?: boolean | number; area?: [number, number, number, number] }) => {
    const de = document.documentElement;
    Object.defineProperty(de, 'clientWidth', { value: 1000, configurable: true });
    Object.defineProperty(de, 'clientHeight', { value: 800, configurable: true });
    const sz = [Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'), Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')];
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 200 });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 100 });
    const el = document.createElement('div'), stage = document.createElement('div'), area = document.createElement('div');
    document.body.append(el, stage, area);
    el.getBoundingClientRect = rect(card[0], card[1], 100, 40);
    stage.getBoundingClientRect = rect(...stageR);
    Object.defineProperty(stage, 'clientWidth', { value: stageC[0] });
    Object.defineProperty(stage, 'clientHeight', { value: stageC[1] });
    if (opt.area) area.getBoundingClientRect = rect(...opt.area);
    const r = render(<AnchoredPrompt target={() => el} stage={() => stage} sides={['right']} {...(opt.area ? { area: () => area } : {})} {...(opt.clip === undefined ? {} : { clipToWindow: opt.clip })}><button>Play</button></AnchoredPrompt>);
    const box = r.container.querySelector<HTMLElement>('[data-part=anchored-prompt]')!;
    const out = { x: parseFloat(box.style.left), y: parseFloat(box.style.top) };
    r.unmount();
    for (const [i, n] of ['offsetWidth', 'offsetHeight'].entries()) { if (sz[i]) Object.defineProperty(HTMLElement.prototype, n, sz[i]); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[n]; }
    delete (de as unknown as Record<string, unknown>)['clientWidth'];
    delete (de as unknown as Record<string, unknown>)['clientHeight'];
    return out;
  };
  type T4 = [number, number, number, number];
  type T2 = [number, number];
  const tall: [number, number, number, number] = [0, 0, 1000, 1200];
  it('a stage taller than the window, target near the window bottom: the box stays above the window bottom minus the inset', () => {
    const o = run(tall, [1000, 1200], [400, 760], { clip: true });
    expect(o.y + 100).toBeLessThanOrEqual(799);
  });
  it('without the prop the box goes past the window bottom, as before', () => {
    const o = run(tall, [1000, 1200], [400, 760], {});
    expect(o.y + 100).toBeGreaterThan(799);
    expect(run(tall, [1000, 1200], [400, 760], { clip: false })).toEqual(o);
  });
  it('a number is the inset in client px', () => {
    expect(run(tall, [1000, 1200], [400, 760], { clip: 20 }).y + 100).toBeLessThanOrEqual(780);
  });
  it.each<[string, T4, T2, T2, T4, T4?]>([
    ['target near the bottom of a stage taller than the window', tall, [1000, 1200], [400, 760], [1, 1, 999, 799]],
    ['target near the top of a stage scrolled up', [0, -300, 1000, 1200], [1000, 1200], [400, 10], [1, 1, 999, 799]],
    ['a scaled stage', [0, 0, 750, 900], [1000, 1200], [300, 760], [1, 1, 749, 799]],
    ['an area element', tall, [1000, 1200], [400, 760], [1, 1, 999, 799], [50, 0, 800, 1000]],
  ])('equals the placement of an area element at the intersection: %s', (_n, sr, sc, card, ix, ar) => {
    const clipped = run(sr, sc, card, { clip: true, ...(ar ? { area: ar } : {}) });
    const [x1, y1, x2, y2]: T4 = ar ? [Math.max(ar[0], 1), Math.max(ar[1], 1), Math.min(ar[0] + ar[2], 999), Math.min(ar[1] + ar[3], 799)] : ix;
    const plain = run(sr, sc, card, { area: [x1, y1, x2 - x1, y2 - y1] });
    expect(clipped).toEqual(plain);
  });
  it('an area outside the window leaves the unclipped area', () => {
    const a: [number, number, number, number] = [0, 900, 1000, 100];
    expect(run(tall, [1000, 1200], [400, 920], { clip: true, area: a })).toEqual(run(tall, [1000, 1200], [400, 920], { area: a }));
  });
});
