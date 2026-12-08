import { INK_BLEED_DEFAULTS, PAGE_TURN_DEFAULTS } from './defaults.ts';
import type { Effect } from './effects.ts';

export interface PageTurnSettings {
  /** the side the spine is on: the page swings away from it (default `'left'`) */
  spine?: 'left' | 'right';
  perspective?: number;
  /** the shade that darkens the turning page, a CSS colour (default `--fx-page-shade`) */
  shade?: string;
}

/** K893: the clone is the old page (take it with `layer.start` before the game commits the new text); it turns over the spine and leaves, the live new page is under it. */
export const pageTurn: Effect = ({ call, el, animate }) => {
  const { spine = PAGE_TURN_DEFAULTS.spine, perspective = PAGE_TURN_DEFAULTS.perspective, shade = PAGE_TURN_DEFAULTS.shade } = call.step as PageTurnSettings;
  const left = spine !== 'right';
  const turn = (deg: number): string => `perspective(${String(perspective)}px) rotateY(${String(left ? -deg : deg)}deg)`;
  el.style.transformOrigin = left ? 'left center' : 'right center';
  el.style.backfaceVisibility = 'hidden';
  const cs = getComputedStyle(el);
  if (/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor) && cs.backgroundImage === 'none') el.style.background = `var(--fx-page, ${PAGE_TURN_DEFAULTS.page})`;
  animate(
    [
      { transform: turn(0), boxShadow: 'inset 0 0 0 999px transparent' },
      { transform: turn(90), boxShadow: `inset 0 0 0 999px ${shade}` },
    ],
    { visibility: 'hidden', transform: turn(90) },
  );
  return undefined;
};

export interface InkBleedSettings {
  /** where the ink starts, `[x, y]` in percent of the element (default `[50, 50]`) */
  at?: readonly [number, number];
  /** ink runs across the element from the left instead of spreading from a point */
  across?: boolean;
  /** the width of the soft front, in percent of the spread, narrowing to a sharp edge as the ink soaks in (default 30) */
  blur?: number;
  /** paints the actor with --fx-ink, so the ink covers what is under it (default true; false keeps the actor's own look) */
  fill?: boolean;
}

let registered = false;
const registerInk = (): void => {
  if (registered || typeof CSS === 'undefined' || typeof CSS.registerProperty !== 'function') return;
  registered = true;
  for (const name of ['--fx-ink-r', '--fx-ink-s']) {
    try { CSS.registerProperty({ name, syntax: '<percentage>', inherits: false, initialValue: '0%' }); } catch { /* already registered */ }
  }
};

/** K894: the clone is the ink, over the live page; its front is a soft mask band that narrows as the ink spreads, and it stays until the beat ends. */
export const inkBleed: Effect = ({ call, el, animate }) => {
  const { at = INK_BLEED_DEFAULTS.at, across = INK_BLEED_DEFAULTS.across, blur = INK_BLEED_DEFAULTS.blur, fill = INK_BLEED_DEFAULTS.fill } = call.step as InkBleedSettings;
  registerInk();
  if (fill) {
    el.replaceChildren();
    el.style.background = `var(--fx-ink, ${INK_BLEED_DEFAULTS.ink})`;
  }
  const r = 'var(--fx-ink-r)';
  const mask = across
    ? `linear-gradient(to right, #000 calc(${r} - var(--fx-ink-s)), transparent ${r})`
    : `radial-gradient(circle farthest-corner at ${String(at[0])}% ${String(at[1])}%, #000 calc(${r} - var(--fx-ink-s)), transparent ${r})`;
  el.style.setProperty('mask-image', mask);
  el.style.setProperty('-webkit-mask-image', mask);
  animate(
    [{ '--fx-ink-r': '0%', '--fx-ink-s': `${String(blur)}%` }, { '--fx-ink-r': `${String(100 + blur)}%`, '--fx-ink-s': '0%' }],
    { maskImage: 'none', webkitMaskImage: 'none', visibility: 'visible' },
  );
  return undefined;
};
