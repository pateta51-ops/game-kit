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

export function anchorAt(targetRect: Rect | readonly Rect[], size: { readonly w: number; readonly h: number }, areaRect: Rect, gap = 8): { x: number; y: number } {
  const rs: readonly Rect[] = Array.isArray(targetRect) ? (targetRect as readonly Rect[]) : [targetRect as Rect];
  const p = placePanel(rs, size, areaRect, gap);
  if (rs.length === 0 || !rs.some((t) => p.x < t.x + t.w && p.x + size.w > t.x && p.y < t.y + t.h && p.y + size.h > t.y)) return p;
  const t = rs.length === 1 ? rs[0]! : union(rs);
  const cx = Math.min(Math.max(t.x + t.w / 2 - size.w / 2, areaRect.x), Math.max(areaRect.x, areaRect.x + areaRect.w - size.w));
  const cy = Math.min(Math.max(t.y + t.h / 2 - size.h / 2, areaRect.y), Math.max(areaRect.y, areaRect.y + areaRect.h - size.h));
  const out = (x: number, y: number): number => Math.max(0, areaRect.x - x) + Math.max(0, x + size.w - areaRect.x - areaRect.w) + Math.max(0, areaRect.y - y) + Math.max(0, y + size.h - areaRect.y - areaRect.h);
  const sides = [{ x: cx, y: t.y - gap - size.h }, { x: cx, y: t.y + t.h + gap }, { x: t.x + t.w + gap, y: cy }, { x: t.x - gap - size.w, y: cy }];
  return sides.reduce((b, s) => (out(s.x, s.y) < out(b.x, b.y) ? s : b));
}
