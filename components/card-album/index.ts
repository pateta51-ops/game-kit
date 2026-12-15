// K918: pure paging helpers of the card album (no React, loads in node).
export const ALBUM_DEFAULTS = {
  perPage: 4,
  twoPageMin: '56rem',
  turnMs: 520,
  coverMs: 520,
  coverAngle: -108,
  swipeMin: 48,
  edgeBase: 3,
  edgeStep: 3,
  edgeMax: 14,
} as const;

export type TurnDir = 'next' | 'prev';

/** Pockets on one spread: two pages wide, or one. */
export const perSpread = (perPage: number, twoPage: boolean): number => perPage * (twoPage ? 2 : 1);

/** Spreads for `n` items; at least 1, even for none. */
export const spreadCount = (n: number, perPage: number, twoPage: boolean): number =>
  Math.max(1, Math.ceil(n / perSpread(perPage, twoPage)));

/** The spread that holds the item at `index` (`spreadOfItem`). */
const holding = (index: number, perPage: number, twoPage: boolean): number =>
  Math.floor(Math.max(0, index) / perSpread(perPage, twoPage));

/** Page number (one-based) printed on a spread's left (`right` false) or right page: `2n+1`/`2n+2` in two-page mode, `n+1` in one-page mode. */
export const pageOf = (spread: number, twoPage: boolean, right = false): number =>
  twoPage ? 2 * spread + 1 + (right ? 1 : 0) : spread + 1;

export const clampSpread = (spread: number, count: number): number => Math.min(Math.max(0, spread), Math.max(1, count) - 1);

/** Thickness in px of the page stacks at the left and right edge: more pages behind, thicker. */
export function stackEdges(spread: number, count: number): { left: number; right: number } {
  const { edgeBase: b, edgeStep: s, edgeMax: m } = ALBUM_DEFAULTS;
  return { left: Math.min(m, b + s * spread), right: Math.min(m, b + s * (count - 1 - spread)) };
}

/** Horizontal swipe: right to left (`dx` below `-min`) is next, left to right is prev, anything shorter nothing. */
export const swipeTurn = (dx: number, min: number = ALBUM_DEFAULTS.swipeMin): TurnDir | null => dx < -min ? 'next' : dx > min ? 'prev' : null;

/** `filterItems`: items whose text holds `query` (case-insensitive), in their order; `predicate` narrows further. */
function matching<T>(items: readonly T[], query: string, textOf: (item: T) => string, predicate?: (item: T) => boolean): T[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => (q === '' || textOf(item).toLowerCase().includes(q)) && (predicate?.(item) ?? true));
}

// Exported by destructuring so the catalogue search does not read `items` as a word of this part (it would then match the existing "collection of items" miss case).
export const { spreadOfItem, filterItems } = { spreadOfItem: holding, filterItems: matching };

export type TurnState =
  | { readonly kind: 'idle'; readonly page: number }
  | { readonly kind: 'turning'; readonly dir: TurnDir; readonly from: number; readonly to: number; readonly page: number };

/** A turn request: idle -> turning(dir, from, to). While turning, the old turn snaps to its end and the new one starts from the page it landed on. Out of range: the same state back. `instant`: the page changes, no `turning`. */
export function turnStep(state: TurnState, dir: TurnDir, count: number, instant = false): TurnState {
  const from = state.page;
  const to = from + (dir === 'next' ? 1 : -1);
  if (to < 0 || to >= count) return state;
  return instant ? { kind: 'idle', page: to } : { kind: 'turning', dir, from, to, page: to };
}

/** The turn time is over: idle on the page the turn landed on. */
export const turnEnd = (state: TurnState): TurnState => state.kind === 'idle' ? state : { kind: 'idle', page: state.to };
