// The open lookup, a store of its own (lifted from warps src/ui/glossary/lookupStore.ts and lookupLayout.ts): the entries
// opened (the last one shown) and where the link was on the screen. Opening, following, going back and closing touch only
// this store, so a lookup never changes the game.
import { create } from 'zustand';
import { anchorAt, coveredBy, type Rect, type Side } from '../anchored-prompt/anchor.ts';

/** A box on the screen in CSS pixels: where the link was pressed. */
export interface LookupAnchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type LookupSide = Side;
export interface LookupPlacement {
  side: LookupSide | 'fallback';
  rect: LookupAnchor;
}

interface LookupState {
  trail: string[];
  anchor: LookupAnchor | null;
  open: (id: string, anchor?: LookupAnchor | null) => void;
  follow: (id: string) => void;
  back: () => void;
  close: () => void;
}

export const useLookup = create<LookupState>()((set, get) => ({
  trail: [],
  anchor: null,
  open: (id, anchor = null) => {
    set({ trail: [id], anchor });
  },
  follow: (id) => {
    const trail = get().trail;
    if (trail.at(-1) !== id) set({ trail: [...trail, id] });
  },
  back: () => {
    set({ trail: get().trail.slice(0, -1) });
  },
  close: () => {
    set({ trail: [], anchor: null });
  },
}));

export const anchorOf = (el: Element): LookupAnchor => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

/** Open an entry from a link: inside the open lookup it follows (Back returns), elsewhere it opens beside the link. */
export function openEntry(id: string, el: Element): void {
  const store = useLookup.getState();
  if (el.closest('[data-lookup]') !== null && store.trail.length > 0) store.follow(id);
  else store.open(id, anchorOf(el));
}

const horizontalSides = ['right', 'left'] as const;
const toRect = (r: LookupAnchor): Rect => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top });

/** Where a popover goes, and the side used to place it. */
export function lookupPosition(
  a: LookupAnchor,
  size: { width: number; height: number },
  screen: { width: number; height: number },
  gap = 12,
  { prefer = horizontalSides, avoid = [] }: { prefer?: readonly LookupSide[]; avoid?: readonly LookupAnchor[] } = {},
): { left: number; top: number; side: LookupPlacement['side'] } {
  const horizontal = prefer.filter((side) => side === 'right' || side === 'left');
  const vertical = prefer.some((side) => side === 'below' || side === 'above');
  if (vertical) {
    const target = toRect(a);
    const panel = { w: size.width, h: size.height };
    const area = { x: gap, y: gap, w: screen.width - 2 * gap, h: screen.height - 2 * gap };
    const keepClear = avoid.map(toRect);
    const at = anchorAt(target, panel, area, gap, { sides: prefer, keepClear });
    const { x, y } = at;
    // Match anchorAt's target union and clamped side candidates.
    const { x: tx, y: ty } = target;
    const w = tx + target.w - tx;
    const h = ty + target.h - ty;
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, Math.max(lo, hi)));
    const cx = clamp(tx + w / 2 - panel.w / 2, area.x, area.x + area.w - panel.w);
    const cy = clamp(ty + h / 2 - panel.h / 2, area.y, area.y + area.h - panel.h);
    const candidates = {
      above: { x: cx, y: ty - gap - panel.h },
      below: { x: cx, y: ty + h + gap },
      right: { x: tx + w + gap, y: cy },
      left: { x: tx - gap - panel.w, y: cy },
    };
    const side = [...prefer, ...(['above', 'below', 'right', 'left'] as const)]
      .find((s) => candidates[s]?.x === x && candidates[s].y === y);
    // anchorAt can fall back to a corner or leave the area. Accept only a clear placement at a side.
    if (side !== undefined && x >= area.x && y >= area.y && x + panel.w <= area.x + area.w && y + panel.h <= area.y + area.h
      && coveredBy(at, panel, [target, ...keepClear]).length === 0) return { left: x, top: y, side };
  }
  const clamp = (v: number, max: number): number => Math.max(gap, Math.min(v, max - gap));
  const top = clamp(a.top, screen.height - size.height);
  const spot = {
    right: a.right + gap + size.width <= screen.width - gap ? a.right + gap : undefined,
    left: a.left - gap - size.width >= gap ? a.left - gap - size.width : undefined,
  };
  const hits = (l: number): boolean => avoid.some((r) => l < r.right && l + size.width > r.left && top < r.bottom && top + size.height > r.top);
  const sides = (vertical && horizontal.length === 0 ? horizontalSides : horizontal).filter((s) => spot[s] !== undefined);
  const side = sides.find((s) => !hits(spot[s]!)) ?? sides[0];
  const left = side === undefined ? (screen.width - size.width) / 2 : spot[side]!;
  return { left: clamp(left, screen.width - size.width), top, side: side ?? 'fallback' };
}

export function besideAnchor(...args: Parameters<typeof lookupPosition>): { left: number; top: number } {
  const { left, top } = lookupPosition(...args);
  return { left, top };
}
