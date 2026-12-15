import { prefersReducedMotion, withReducedMotion, type Speed } from '../motion-frame/index.ts';
import { DEFAULT_FINISHES, SHINE_DEFAULTS, easeStep, orbitAt, pointerFractions, pointerVars, resolveFinish, settled, springStep, type FinishDef, type FinishRegistry } from './index.ts';
import { paintShine } from './gl.ts';

export interface ShineOptions {
  finish: string;
  finishes?: FinishRegistry | undefined;
  /** the player's motion setting; a function is read at each use. 0, 'instant' or reduced motion: still */
  speed?: Speed | (() => Speed) | undefined;
  idle?: boolean | undefined;
  phase?: number | undefined;
  maxDeg?: number | undefined;
  onActivate?: (() => void) | undefined;
}

export interface ShineBinding {
  update(opts: ShineOptions): void;
  destroy(): void;
}

type Mode = 'rest' | 'idle' | 'active' | 'resetting';
const { orbit, keyStep, clickSlopPx, frameMs, spring } = SHINE_DEFAULTS;
const MQ = '(prefers-reduced-motion: reduce)';
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function bindShine(el: HTMLElement, initial: ShineOptions): ShineBinding {
  let o = initial;
  let mode: Mode = 'rest';
  let raf = 0;
  let last = -Infinity;
  let time = 0;
  let sx = { p: 50, v: 0 };
  let sy = { p: 50, v: 0 };
  let tx = 50;
  let ty = 50;
  let light = 0;
  let tlight = 0;
  let hidden = typeof document !== 'undefined' && document.hidden;
  let offscreen = false;
  let captured: number | null = null;
  let pressed = false;
  let suppress = false;
  let downX = 0;
  let downY = 0;
  let space = false;
  const offs: (() => void)[] = [];
  const on = (t: EventTarget, type: string, fn: (e: never) => void, opt?: AddEventListenerOptions): void => {
    t.addEventListener(type, fn as EventListener, opt);
    offs.push(() => { t.removeEventListener(type, fn as EventListener, opt); });
  };

  const finish = (): FinishDef | null => resolveFinish(o.finish, o.finishes ?? DEFAULT_FINISHES);
  const speed = (): Speed => {
    const s = typeof o.speed === 'function' ? o.speed() : (o.speed ?? 1);
    return withReducedMotion(s, prefersReducedMotion());
  };
  const still = (): boolean => { const s = speed(); return s === 'instant' || !(s > 0); };
  const idleOn = (): boolean => !!o.idle && finish() !== null && !still() && !hidden;
  const maxDeg = (): number => o.maxDeg ?? SHINE_DEFAULTS.maxDeg;
  const set = (name: string, value: string): void => { el.style.setProperty(`--shine-${name}`, value); };

  const writeFinish = (): void => {
    const f = finish();
    el.setAttribute('data-shine-finish', f ? o.finish : 'none');
    if (f) {
      set('glow', f.glow); set('glow-active', f.glowActive); set('ink', f.ink);
      set('sweep-a', f.sweep[0]); set('sweep-b', f.sweep[1]); set('sweep-ms', `${String(f.sweepMs)}ms`);
      set('rim-a', f.rimColors[0]); set('rim-b', f.rimColors[1]); set('rim-width', `${String(f.rimWidth * 100)}%`);
      set('canvas', String(f.canvas)); set('etch', String(f.etch)); set('sparkle', String(f.sparkle)); set('rim', f.rim === 'none' ? '0' : '1');
    }
    el.toggleAttribute('data-shine-full', !!f?.fullArt);
  };

  const flags = (): void => {
    el.toggleAttribute('data-shine-idle', idleOn());
    el.toggleAttribute('data-shine-inspecting', !still() && (mode === 'active' || mode === 'resetting'));
  };

  const write = (): void => {
    const calm = mode === 'idle' || still();
    const full = pointerVars(sx.p / 100, sy.p / 100, still() ? 0 : maxDeg() * (mode === 'idle' ? orbit.tiltScale : 1));
    const f = finish();
    const shadow = mode === 'idle' || still() ? pointerVars(0.5, 0.5, 0) : full;
    set('x', `${String(full.x)}%`); set('y', `${String(full.y)}%`);
    set('fx', String(full.fx)); set('fy', String(full.fy));
    set('sx', `${String(full.sx)}%`); set('sy', `${String(full.sy)}%`);
    set('light', String(light));
    set('tilt-x', `${String(full.tiltX)}deg`); set('tilt-y', `${String(full.tiltY)}deg`);
    set('shadow-x', `${String(calm ? shadow.shadowX : full.shadowX)}px`); set('shadow-y', `${String(calm ? shadow.shadowY : full.shadowY)}px`);
    flags();
    const canvas = el.querySelector('canvas');
    if (canvas && f) paintShine(canvas, { fx: full.fx, fy: full.fy, intensity: f.rest + (1 - f.rest) * light, time: still() ? 0 : time, finish: f });
  };

  const cancel = (): void => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const needs = (): boolean => {
    if (still() || hidden) return false;
    if (mode === 'idle') return !offscreen;
    if (mode === 'resetting') return true;
    return mode === 'active' && (idleOn() || !(settled(sx, tx) && settled(sy, ty) && Math.abs(light - tlight) < 0.006));
  };
  const schedule = (): void => {
    if (raf || typeof requestAnimationFrame !== 'function' || !needs()) return;
    raf = requestAnimationFrame(frame);
  };
  function frame(ts: number): void {
    raf = 0;
    if (!needs()) return;
    if (ts - last < (mode === 'idle' ? frameMs.idle : frameMs.active)) { schedule(); return; }
    last = ts;
    time = ts / 1000;
    if (mode === 'idle') {
      const t = orbitAt(time, o.phase ?? 0);
      sx = { p: easeStep(sx.p, t.x, orbit.ease), v: 0 };
      sy = { p: easeStep(sy.p, t.y, orbit.ease), v: 0 };
      light = easeStep(light, finish()?.idle ?? 0, orbit.lightEase);
    } else {
      sx = springStep(sx, tx, spring.stiffness, spring.damping);
      sy = springStep(sy, ty, spring.stiffness, spring.damping);
      light = easeStep(light, tlight, spring.light);
      if (settled(sx, tx) && settled(sy, ty) && Math.abs(light - tlight) < 0.006) {
        sx = { p: tx, v: 0 }; sy = { p: ty, v: 0 }; light = tlight;
        if (mode === 'resetting') mode = idleOn() ? 'idle' : 'rest';
      }
    }
    write();
    schedule();
  }

  const rest = (): void => {
    cancel();
    mode = 'rest'; tx = ty = 50; sx = { p: 50, v: 0 }; sy = { p: 50, v: 0 }; light = tlight = 0;
    captured = null; pressed = false;
    write();
    if (idleOn()) { mode = 'idle'; flags(); schedule(); }
  };
  const reset = (): void => {
    tx = ty = 50;
    tlight = idleOn() ? (finish()?.idle ?? 0) : 0;
    if (still()) { sx = { p: 50, v: 0 }; sy = { p: 50, v: 0 }; light = tlight; mode = 'rest'; write(); return; }
    mode = 'resetting';
    flags();
    schedule();
  };
  const point = (fx: number, fy: number): void => {
    tx = fx * 100; ty = fy * 100; tlight = 1;
    if (still()) { sx = { p: tx, v: 0 }; sy = { p: ty, v: 0 }; light = 1; mode = 'active'; write(); return; }
    if (mode === 'idle' || mode === 'rest' || mode === 'resetting') mode = 'active';
    flags();
    schedule();
  };
  const pointAt = (e: MouseEvent): void => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const { fx, fy } = pointerFractions(e.clientX, e.clientY, r);
    point(fx, fy);
  };
  const touchy = (e: PointerEvent): boolean => e.pointerType === 'touch' || e.pointerType === 'pen';
  const stop = (e: Event): void => { e.stopPropagation(); };

  on(el, 'pointerdown', (e: PointerEvent) => {
    stop(e);
    if (e.isPrimary === false) return;
    if (touchy(e)) {
      if (captured !== null) return;
      captured = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
    }
    pressed = true; suppress = false; downX = e.clientX; downY = e.clientY;
    pointAt(e);
  });
  on(el, 'pointermove', (e: PointerEvent) => {
    stop(e);
    if (e.isPrimary === false) return;
    if (pressed && Math.hypot(e.clientX - downX, e.clientY - downY) > clickSlopPx) suppress = true;
    if (touchy(e) && captured !== e.pointerId) return;
    pointAt(e);
  });
  const release = (e: PointerEvent, cancelled: boolean): void => {
    stop(e);
    if (cancelled && pressed) suppress = true;
    pressed = false;
    if (captured !== null && captured === e.pointerId) { captured = null; reset(); }
    else if (cancelled && !touchy(e)) reset();
  };
  on(el, 'pointerup', (e: PointerEvent) => { release(e, false); });
  on(el, 'pointercancel', (e: PointerEvent) => { release(e, true); });
  on(el, 'lostpointercapture', (e: PointerEvent) => { if (captured !== null) release(e, true); });
  on(el, 'pointerleave', (e: PointerEvent) => {
    stop(e);
    if (captured !== null || touchy(e)) return;
    if (pressed) suppress = true;
    pressed = false;
    reset();
  });
  on(el, 'click', (e: MouseEvent) => {
    stop(e);
    if (suppress) { suppress = false; e.preventDefault(); return; }
    o.onActivate?.();
  });
  on(el, 'keydown', (e: KeyboardEvent) => {
    const a = ARROWS[e.key];
    if (a) {
      e.preventDefault();
      tx = Math.min(100, Math.max(0, tx + a[0] * keyStep)); ty = Math.min(100, Math.max(0, ty + a[1] * keyStep));
      point(tx / 100, ty / 100);
    } else if (e.key === 'Escape' || e.key === 'Home') {
      if (mode === 'active' || mode === 'resetting') reset();
    } else if (o.onActivate && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Enter' && !e.repeat) o.onActivate();
      if (e.key === ' ') space = !e.repeat;
    }
  });
  on(el, 'keyup', (e: KeyboardEvent) => {
    if (e.key !== ' ' || !o.onActivate) return;
    e.preventDefault(); e.stopPropagation();
    if (space) { space = false; o.onActivate(); }
  });
  on(el, 'focusout', (e: FocusEvent) => {
    if (!(e.relatedTarget instanceof Node) || !el.contains(e.relatedTarget)) { if (mode === 'active' || mode === 'resetting') reset(); }
  });
  if (typeof window !== 'undefined') on(window, 'blur', () => { if (mode === 'active' || mode === 'resetting') reset(); });
  if (typeof document !== 'undefined') {
    on(document, 'visibilitychange', () => {
      hidden = document.hidden;
      rest();
    });
  }
  const mq = typeof matchMedia === 'function' ? matchMedia(MQ) : null;
  if (mq) {
    const change = (): void => { rest(); };
    mq.addEventListener('change', change);
    offs.push(() => { mq.removeEventListener('change', change); });
  }
  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (!e) return;
      offscreen = !e.isIntersecting;
      if (offscreen) cancel(); else schedule();
    }, { rootMargin: '120px' });
    io.observe(el);
  }

  writeFinish();
  rest();

  return {
    update(next) { o = next; writeFinish(); rest(); },
    destroy() {
      cancel();
      for (const off of offs.splice(0)) off();
      io?.disconnect();
      el.removeAttribute('data-shine-idle');
      el.removeAttribute('data-shine-inspecting');
    },
  };
}
