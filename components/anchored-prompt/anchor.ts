// Where a choice box goes beside the clicked target. Pure geometry; `placePanel` (tutorial) does the placing.
import { placePanel, type Rect } from '../tutorial/place.ts';

export type { Rect };

/** A window rect in a scaled stage's own units: minus the stage's corner, divided by its per-axis scale. */
export function toStageRect(rect: Rect, stageRect: Rect, scale: { readonly x: number; readonly y: number }): Rect {
  return { x: (rect.x - stageRect.x) / scale.x, y: (rect.y - stageRect.y) / scale.y, w: rect.w / scale.x, h: rect.h / scale.y };
}

/** The box's top-left: beside the target (above, below, right, left), inside the area when a side fits, never on a target (else the side that leaves the area least). */
const union = (rs: readonly Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

export type Side = 'right' | 'left' | 'below' | 'above';
export interface AnchorOptions {
  /** Preferred side order: the first side that fits inside the area, clear of every target and keepClear rect (K811). */
  readonly sides?: readonly Side[] | undefined;
  /** Rects the box keeps clear of when a side around the target allows it (K811). */
  readonly keepClear?: readonly Rect[] | undefined;
}

export function anchorAt(targetRect: Rect | readonly Rect[], size: { readonly w: number; readonly h: number }, areaRect: Rect, gap = 8, opts?: AnchorOptions): { x: number; y: number } {
  const own: readonly Rect[] = Array.isArray(targetRect) ? (targetRect as readonly Rect[]) : [targetRect as Rect];
  const rs: readonly Rect[] = [...own, ...(opts?.keepClear ?? [])];
  if (own.length > 0 && (opts?.sides?.length || opts?.keepClear?.length)) {
    const u = union(own), clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
    const cx = clamp(u.x + u.w / 2 - size.w / 2, areaRect.x, areaRect.x + areaRect.w - size.w), cy = clamp(u.y + u.h / 2 - size.h / 2, areaRect.y, areaRect.y + areaRect.h - size.h);
    const at: Record<Side, { x: number; y: number }> = { above: { x: cx, y: u.y - gap - size.h }, below: { x: cx, y: u.y + u.h + gap }, right: { x: u.x + u.w + gap, y: cy }, left: { x: u.x - gap - size.w, y: cy } };
    const ok = (q: { x: number; y: number }): boolean => q.x >= areaRect.x && q.y >= areaRect.y && q.x + size.w <= areaRect.x + areaRect.w && q.y + size.h <= areaRect.y + areaRect.h && !rs.some((t) => q.x < t.x + t.w && q.x + size.w > t.x && q.y < t.y + t.h && q.y + size.h > t.y);
    const hit = [...(opts.sides ?? []), ...(['above', 'below', 'right', 'left'] as const)].map((k) => at[k]).find(ok);
    if (hit) return hit;
  }
  const p = placePanel(own, size, areaRect, gap);
  if (own.length === 0 || !own.some((t) => p.x < t.x + t.w && p.x + size.w > t.x && p.y < t.y + t.h && p.y + size.h > t.y)) return p;
  const t = own.length === 1 ? own[0]! : union(own);
  const cx = Math.min(Math.max(t.x + t.w / 2 - size.w / 2, areaRect.x), Math.max(areaRect.x, areaRect.x + areaRect.w - size.w));
  const cy = Math.min(Math.max(t.y + t.h / 2 - size.h / 2, areaRect.y), Math.max(areaRect.y, areaRect.y + areaRect.h - size.h));
  const out = (x: number, y: number): number => Math.max(0, areaRect.x - x) + Math.max(0, x + size.w - areaRect.x - areaRect.w) + Math.max(0, areaRect.y - y) + Math.max(0, y + size.h - areaRect.y - areaRect.h);
  const sides = [{ x: cx, y: t.y - gap - size.h }, { x: cx, y: t.y + t.h + gap }, { x: t.x + t.w + gap, y: cy }, { x: t.x - gap - size.w, y: cy }];
  return sides.reduce((b, s) => (out(s.x, s.y) < out(b.x, b.y) ? s : b));
}

/** `area` (client px) cut to the window minus `inset` px on each side; `viewport` is documentElement.clientWidth/Height. An empty cut returns `area` unchanged (K888). */
export function clipArea(area: Rect, inset: number, viewport: { readonly w: number; readonly h: number }): Rect {
  const x1 = Math.max(area.x, inset), y1 = Math.max(area.y, inset), x2 = Math.min(area.x + area.w, viewport.w - inset), y2 = Math.min(area.y + area.h, viewport.h - inset);
  return x2 > x1 && y2 > y1 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : area;
}

/** Indexes of the rects a placed box (top-left `at`, `size`) overlaps; `[]` when clear. Touching edges do not count (K818). */
export function coveredBy(at: { readonly x: number; readonly y: number }, size: { readonly w: number; readonly h: number }, rects: readonly Rect[]): number[] {
  return rects.flatMap((t, i) => (at.x < t.x + t.w && t.x < at.x + size.w && at.y < t.y + t.h && t.y < at.y + size.h ? [i] : []));
}
