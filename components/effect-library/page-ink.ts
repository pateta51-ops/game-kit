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
  const { spine = 'left', perspective = 1400, shade = 'var(--fx-page-shade, rgba(40, 30, 20, .45))' } = call.step as PageTurnSettings;
  const left = spine !== 'right';
  const turn = (deg: number): string => `perspective(${String(perspective)}px) rotateY(${String(left ? -deg : deg)}deg)`;
  el.style.transformOrigin = left ? 'left center' : 'right center';
  el.style.backfaceVisibility = 'hidden';
  const cs = getComputedStyle(el);
  if (/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor) && cs.backgroundImage === 'none') el.style.background = 'var(--fx-page, #f4ecd8)';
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
  /** the soft edge in px that sharpens as the ink soaks in */
  blur?: number;
  /** paints the actor with --fx-ink, so the ink covers what is under it (default true; false keeps the actor's own look) */
  fill?: boolean;
}

/** K894: the clone is the ink, over the live page; it spreads and stays until the beat ends. */
export const inkBleed: Effect = ({ call, el, animate }) => {
  const { at = [50, 50], across = false, blur = 6, fill = true } = call.step as InkBleedSettings;
  if (fill) {
    el.replaceChildren();
    el.style.background = 'var(--fx-ink, #1b1511)';
  }
  const from = across ? 'inset(0 100% 0 0)' : `circle(0% at ${String(at[0])}% ${String(at[1])}%)`;
  const to = across ? 'inset(0 0 0 0)' : `circle(150% at ${String(at[0])}% ${String(at[1])}%)`;
  animate(
    [{ clipPath: from, filter: `blur(${String(blur)}px)`, opacity: .6 }, { clipPath: to, filter: 'blur(0px)', opacity: 1 }],
    { clipPath: to, filter: 'none', opacity: '1', visibility: 'visible' },
  );
  return undefined;
};
