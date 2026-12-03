import { UNDER_LIFT_MS, UNDER_SETTLE_MS, type Timed } from './plan.ts';

interface Lift {
  settle(): void | Promise<void> | Animation;
  end?(): void;
}
export type LiftPile = (pile: HTMLElement, speed: number) => Lift | undefined;
export interface Side { el: HTMLElement; make: () => HTMLElement; frames: Keyframe[] }

const px = (n: number) => `${String(n)}px`;

function outline(rect: DOMRect, origin: DOMRect) {
  const left = px(rect.left - origin.left), right = px(rect.right - origin.left);
  const top = px(rect.top - origin.top), bottom = px(rect.bottom - origin.top);
  return `${left} ${top}, ${right} ${top}, ${right} ${bottom}, ${left} ${bottom}, ${left} ${top}`;
}

/** Place a viewport-sized card beneath the pile, including on a scaled table. */
function besidePile(carrier: HTMLElement, pile: HTMLElement, to: DOMRect) {
  Object.assign(carrier.style, { left: '0', top: '0' });
  pile.before(carrier);
  const space = carrier.getBoundingClientRect();
  const sx = space.width / to.width || 1;
  const sy = space.height / to.height || 1;
  Object.assign(carrier.style, { left: px((to.left - space.left) / sx), top: px((to.top - space.top) / sy), scale: `${String(1 / sx)} ${String(1 / sy)}` });
}

export function underFlight(t: Timed, pile: HTMLElement, to: DOMRect, sides: Side[], speed: number, startedAt: number, lift?: LiftPile, previous?: Promise<void>) {
  const carrier = document.createElement('div');
  carrier.setAttribute('aria-hidden', 'true');
  carrier.dataset['motionUnder'] = '';
  Object.assign(carrier.style, { position: 'fixed', left: px(to.left), top: px(to.top), width: px(to.width), height: px(to.height),
    pointerEvents: 'none', visibility: 'hidden', transformOrigin: '0 0' });
  document.body.append(carrier);
  for (const { el, frames } of sides) {
    Object.assign(el.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', margin: '0', zIndex: 'auto',
      transform: frames[0]!.transform, opacity: frames[0]!.opacity ?? '1' });
    carrier.append(el);
  }
  const card = sides[0]!.el.getBoundingClientRect();
  const deck = pile.getBoundingClientRect();
  const left = Math.min(deck.left, to.left);
  const right = Math.max(deck.right, to.right);
  const overlaps = card.left < right && card.right > left && card.top < Math.max(deck.bottom, to.bottom) && card.bottom > Math.min(deck.top, to.top);
  if (overlaps) besidePile(carrier, pile, to);
  const clearance = card.left - left <= right - card.right ? left - card.right : right - card.left;
  const clear = `translateX(${px(clearance)})`;
  const flightMs = t.ms - (UNDER_LIFT_MS + UNDER_SETTLE_MS) * speed;
  const withdraw = overlaps ? flightMs / 2 : 0;
  const insert = withdraw + UNDER_LIFT_MS * speed;
  const land = t.ms - UNDER_SETTLE_MS * speed;
  const style = getComputedStyle(pile);
  const depth = Math.max(2, Number(style.zIndex) || 0);
  let raised: Lift | undefined;
  let settled = false;
  let stopped = false;
  let settling: Promise<void> | undefined;
  let outside: HTMLElement | undefined;
  let phaseStart = startedAt + t.delay;
  const animations: Animation[] = [];
  const timers: number[] = [];
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const done = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
  const fail = (error: unknown) => { reject(error); finish(); };
  const at = (offset: number, f: () => void) => {
    const run = () => {
      if (stopped) return;
      try { f(); } catch (error) { fail(error); }
    };
    const wait = phaseStart + offset - performance.now();
    if (wait > 0) timers.push(window.setTimeout(run, wait));
    else run();
  };
  const travel = (el: HTMLElement, frames: Keyframe[], duration: number, startTime?: CSSNumberish | null) => {
    const a = el.animate(frames, { duration, easing: 'ease-in-out', fill: 'both' });
    if (startTime != null) a.startTime = startTime;
    animations.push(a);
  };
  const settle = () => {
    settled = true;
    const result = raised?.settle();
    if (result && 'then' in result) {
      settling = result;
      void result.catch((error: unknown) => { if (!stopped) fail(error); });
    }
  };
  function finish() {
    if (stopped) return;
    stopped = true;
    timers.forEach((id) => window.clearTimeout(id));
    try {
      if (!settled && !raised?.end) settle();
      raised?.end?.();
    } catch (error) { reject(error); }
    animations.forEach((a) => a.cancel());
    carrier.remove();
    outside?.remove();
    resolve();
  }
  const start = () => {
    if (stopped) return;
    if (previous) phaseStart = Math.max(phaseStart, performance.now());
    carrier.style.visibility = 'visible';
    carrier.style.zIndex = overlaps ? String(depth + 1) : '1000';
    // A static pile needs a positioned layer too. Cancelling restores the game's CSS on exit.
    const layer = { position: style.position === 'static' || !style.position ? 'relative' : style.position, zIndex: depth };
    animations.push(pile.animate([layer, layer], { duration: t.ms, fill: 'both' }));
    if (withdraw) travel(carrier, [{ transform: 'none' }, { transform: clear }], withdraw);
    at(withdraw, () => {
      if (withdraw) animations.at(-1)!.finish();
      if (overlaps) carrier.style.zIndex = String(depth - 1);
      raised = lift?.(pile, speed);
    });
    at(insert, () => {
      const startTime = overlaps ? undefined : document.timeline?.currentTime;
      if (!overlaps) {
        // Complementary clips let the exposed edge cross a clipping ancestor while the pile paints over the overlap.
        const hole = outline(pile.getBoundingClientRect(), to);
        const viewport = outline(new DOMRect(0, 0, window.innerWidth, window.innerHeight), to);
        outside = carrier.cloneNode(false) as HTMLElement;
        outside.style.clipPath = `polygon(evenodd, ${viewport}, ${hole})`;
        document.body.append(outside);
        besidePile(carrier, pile, to);
        carrier.style.zIndex = String(depth - 1);
        carrier.style.clipPath = `polygon(${hole})`;
        for (const { el, make, frames } of sides) {
          const copy = make();
          copy.style.cssText = el.style.cssText;
          el.replaceWith(copy);
          outside.append(el);
          travel(copy, frames, land - insert, startTime);
        }
      }
      if (withdraw) travel(carrier, [{ transform: clear }, { transform: 'none' }], land - insert);
      for (const { el, frames } of sides) travel(el, frames, land - insert, startTime);
    });
    at(land, () => {
      for (const a of animations.slice(1)) a.finish();
      outside?.remove();
      carrier.style.clipPath = '';
      settle();
    });
    at(t.ms, () => { if (settling) void settling.then(finish, fail); else finish(); });
  };
  at(0, () => { if (previous) void previous.then(start).catch(fail); else start(); });
  return { done, finish };
}
